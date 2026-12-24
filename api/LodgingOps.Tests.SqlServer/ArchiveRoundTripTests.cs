using LodgingOps.Api.Services;
using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests.SqlServer;

/// <summary>Foreign keys and unique indexes only exist on a real server: delete and import must get their order right.</summary>
[Collection(SqlServerCollection.Name)]
public class ArchiveRoundTripTests(SqlServerFixture sql)
{
    private sealed class NoStorage : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult(fileName);
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    [Fact]
    public async Task A_disaster_response_can_be_archived_deleted_and_imported_back()
    {
        await using var db = await sql.CreateDatabaseAsync();
        var dr = Seed.DisasterResponse(db, drNumber: 646, fiscalYear: 2027);
        var client = Seed.Client(db, dr);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), contractId: 5);
        Seed.LodgingRequest(db, dr, "646-27C-Smith-01", client, contract);
        var amendment = Seed.LodgingRequest(db, dr, "646-27-0001-A1", contract: contract, actionType: LodgingRequestActionType.Extension);
        var taxType = await db.LookupValues.FirstAsync(l => l.Category == LookupCategory.TaxType);
        db.AddRange(
            new ContractAmendment { ContractId = contract.Id, Sequence = 1, AmendmentId = "5-A1", LodgingRequestId = amendment.Id },
            new ContractTax { ContractId = contract.Id, TaxTypeId = taxType.Id },
            new ContractLink { ContractId = contract.Id, Name = "Folio", Url = "https://example.org" },
            new ContractDocument { ContractId = contract.Id, FileName = "a.pdf", ContentType = "application/pdf", StoragePath = "a.pdf" });
        await db.SaveChangesAsync();

        // A new context per step, as each request has in the app.
        DisasterArchiveService Service() => new(SqlServerFixture.Another(db), new TestCurrentUser(), new NoStorage());
        var file = (await Service().ArchiveAsync(dr.Id, default)).Value!.Content;

        var deleted = await Service().DeleteAsync(dr.Id, new MemoryStream(file), "646-27", default);
        Assert.Equal(OutcomeKind.Ok, deleted.Kind);
        var imported = await Service().ImportAsync(new MemoryStream(file), null, default);

        Assert.Equal(OutcomeKind.Ok, imported.Kind);
        var after = SqlServerFixture.Another(db);
        Assert.Equal(2, await after.LodgingRequests.CountAsync());
        Assert.Equal(1, await after.ContractAmendments.CountAsync());
        Assert.Equal(1, await after.ContractTaxes.CountAsync());
        Assert.Equal(1, await after.ContractDocuments.CountAsync());
    }
}
