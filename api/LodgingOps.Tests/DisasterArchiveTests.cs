using System.Text;
using LodgingOps.Api.Services;
using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Tests;

public class DisasterArchiveTests
{
    private sealed class MemoryStorage : IDocumentStorageService
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public async Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct)
        {
            using var copy = new MemoryStream();
            await content.CopyToAsync(copy, ct);
            var path = $"{contractId}/{fileName}";
            Files[path] = copy.ToArray();
            return path;
        }

        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) =>
            Files.TryGetValue(storagePath, out var bytes) ? Task.FromResult<Stream>(new MemoryStream(bytes)) : throw new FileNotFoundException(storagePath);

        public Task DeleteAsync(string storagePath, CancellationToken ct) { Files.Remove(storagePath); return Task.CompletedTask; }
    }

    private static DisasterArchiveService Service(ApplicationDbContext db, IDocumentStorageService? storage = null) =>
        new(db, new TestCurrentUser(), storage ?? new MemoryStorage());

    /// <summary>A DR with a client, a hotel, contract 5 and a staff, a client and an amendment request.</summary>
    private static DisasterResponse SeedOperation(ApplicationDbContext db)
    {
        var dr = Seed.DisasterResponse(db, drNumber: 646, fiscalYear: 2027);
        var hotel = Seed.Hotel(db);
        var client = Seed.Client(db, dr);
        var contract = Seed.Contract(db, dr, hotel, contractId: 5);
        var staff = Seed.LodgingRequest(db, dr, "646-27-0001", contract: contract);
        staff.StaffRequestNumber = "646-0001";
        Seed.LodgingRequest(db, dr, "646-27C-Smith-01", client, contract);
        var amendment = Seed.LodgingRequest(db, dr, "646-27-0001-A1", contract: contract, actionType: LodgingRequestActionType.Extension);
        db.ContractAmendments.Add(new ContractAmendment { ContractId = contract.Id, Sequence = 1, AmendmentId = "5-A1", LodgingRequestId = amendment.Id });
        db.ContractLinks.Add(new ContractLink { ContractId = contract.Id, Name = "Folio", Url = "https://example.org" });
        db.ContractLinks.Add(new ContractLink { ContractId = contract.Id, Name = "Bad", Url = "javascript:alert(1)" });
        db.DisasterResponseUsers.Add(new DisasterResponseUser { DisasterResponseId = dr.Id, UserEmail = "dr@example.org" });
        db.SaveChangesAsync().GetAwaiter().GetResult();
        return dr;
    }

    private static async Task<byte[]> ArchiveOf(ApplicationDbContext db, DisasterResponse dr) =>
        (await Service(db).ArchiveAsync(dr.Id, default)).Value!.Content;

    [Fact]
    public async Task Delete_needs_the_typed_number_and_a_current_archive_then_keeps_a_copy_and_the_hotels()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = SeedOperation(db);
        var storage = new MemoryStorage();
        var stale = await ArchiveOf(db, dr);
        Seed.Client(db, dr, "Jones");

        Assert.Equal(OutcomeKind.Conflict, (await Service(db, storage).DeleteAsync(dr.Id, new MemoryStream(stale), "646-27", default)).Kind);
        var current = await ArchiveOf(db, dr);
        Assert.Equal(OutcomeKind.BadRequest, (await Service(db, storage).DeleteAsync(dr.Id, new MemoryStream(current), "646", default)).Kind);
        Assert.Equal(2, await db.Clients.CountAsync());

        var deleted = await Service(db, storage).DeleteAsync(dr.Id, new MemoryStream(current), "646-27", default);

        Assert.Equal((2, 3, 1), (deleted.Value!.Clients, deleted.Value.LodgingRequests, deleted.Value.Contracts));
        Assert.Empty(db.DisasterResponses);
        Assert.Empty(db.Clients);
        Assert.Empty(db.LodgingRequests);
        Assert.Empty(db.Contracts);
        Assert.Empty(db.ContractLinks);
        Assert.Single(db.Hotels);
        Assert.Single(storage.Files);
    }

    [Fact]
    public async Task Import_into_the_same_dr_restores_it_with_the_same_request_ids_and_reuses_the_hotel()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = SeedOperation(db);
        var file = await ArchiveOf(db, dr);
        await Service(db).DeleteAsync(dr.Id, new MemoryStream(file), "646-27", default);

        var result = (await Service(db).ImportAsync(new MemoryStream(file), null, default)).Value!;

        Assert.Equal(("646-27", 0, 1), (result.DroNumber, result.HotelsCreated, result.Imported.Links));
        Assert.Equal(["646-27-0001", "646-27-0001-A1", "646-27C-Smith-01"], (await db.LodgingRequests.Select(l => l.RequestId).ToListAsync()).Order(StringComparer.Ordinal));
        var contract = await db.Contracts.Include(c => c.LodgingRequests).Include(c => c.Amendments).SingleAsync();
        Assert.Equal((5, 3, 1), (contract.ContractId, contract.LodgingRequests.Count, contract.Amendments.Count));
        Assert.Equal("Smith", (await db.LodgingRequests.Include(l => l.Client).SingleAsync(l => l.ClientId != null)).Client!.LastName);
        Assert.Single(db.DisasterResponseUsers);
    }

    [Fact]
    public async Task Import_into_another_dr_renumbers_requests_and_contracts_after_what_is_there()
    {
        await using var db = TestDbContextFactory.Create();
        var source = SeedOperation(db);
        var target = Seed.DisasterResponse(db, drNumber: 999, fiscalYear: 2027);
        Seed.LodgingRequest(db, target, "999-27-0004");
        var file = await ArchiveOf(db, source);

        var result = (await Service(db).ImportAsync(new MemoryStream(file), target.Id, default)).Value!;

        Assert.Equal("999-27", result.DroNumber);
        var requests = await db.LodgingRequests.Where(l => l.DisasterResponseId == target.Id).ToListAsync();
        Assert.Equal(["999-27-0004", "999-27-0005", "999-27-0005-A1", "999-27C-Smith-01"], requests.Select(l => l.RequestId).Order(StringComparer.Ordinal));
        Assert.Equal("999-0001", requests.Single(l => l.RequestId == "999-27-0005").StaffRequestNumber);
        var contract = await db.Contracts.Include(c => c.Amendments).SingleAsync(c => c.DisasterResponseId == target.Id);
        Assert.Equal((6, "6-A1"), (contract.ContractId, contract.Amendments.Single().AmendmentId));
    }

    [Fact]
    public async Task Import_refuses_to_duplicate_existing_ids_and_rejects_files_that_are_not_archives()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = SeedOperation(db);
        var file = await ArchiveOf(db, dr);

        Assert.Equal(OutcomeKind.Conflict, (await Service(db).ImportAsync(new MemoryStream(file), null, default)).Kind);
        Assert.Equal(OutcomeKind.BadRequest, (await Service(db).ImportAsync(new MemoryStream(Encoding.UTF8.GetBytes("not json")), null, default)).Kind);
        Assert.Equal(OutcomeKind.BadRequest, (await Service(db).ImportAsync(new MemoryStream(Encoding.UTF8.GetBytes("{}")), null, default)).Kind);
        Assert.Equal(3, await db.LodgingRequests.CountAsync());
    }
}
