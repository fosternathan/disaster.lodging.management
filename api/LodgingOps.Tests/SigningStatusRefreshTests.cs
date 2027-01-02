using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class SigningStatusesTests
{
    [Theory]
    [InlineData("document.completed", "completed")]
    [InlineData("Document.Sent", "sent")]
    [InlineData("  draft ", "draft")]
    [InlineData(null, "")]
    public void Normalize_drops_the_provider_prefix_and_lower_cases(string? raw, string expected) =>
        Assert.Equal(expected, SigningStatuses.Normalize(raw));

    [Theory]
    [InlineData("document.completed", true)]
    [InlineData("completed", true)]
    [InlineData("document.sent", false)]
    [InlineData(null, false)]
    public void Only_completed_is_final(string? status, bool expected) =>
        Assert.Equal(expected, SigningStatuses.IsFinal(status));
}

public class RefreshSigningStatusTests
{
    private sealed class Stor : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult("x");
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class Tool : IDocumentSigningProvider
    {
        public string Name => "fake";
        public Dictionary<string, string> Statuses { get; } = [];
        public HashSet<string> Missing { get; } = [];
        public List<string> Looked { get; } = [];
        public Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct) => throw new NotSupportedException();
        public Task ArchiveDocumentAsync(string documentId, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct)
        {
            Looked.Add(documentId);
            if (Missing.Contains(documentId)) throw new DocumentSigningException("not found");
            return Task.FromResult(new SigningDocument(documentId, documentId, Statuses[documentId], "https://x"));
        }
    }

    private static ContractSigningController Controller(ApplicationDbContext db, Tool? tool) =>
        new(db, new TestCurrentUser(), NullLogger<ContractSigningController>.Instance, SigningTools.Of(tool), null);

    private static Contract Seeded(ApplicationDbContext db, int contractId, string? envelope, string? status = null)
    {
        var contract = Seed.Contract(db, Seed.DisasterResponse(db, drNumber: 100 + contractId), Seed.Hotel(db, name: $"Inn {contractId}"), contractId);
        contract.EnvelopeId = envelope;
        contract.SigningStatus = status;
        db.SaveChanges();
        return contract;
    }

    [Fact]
    public async Task Saves_the_status_of_a_contract_with_a_document()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seeded(db, 1, "doc-1");
        var tool = new Tool { Statuses = { ["doc-1"] = "document.sent" } };

        var result = ValueOf(await Controller(db, tool).RefreshSigningStatus(default));

        Assert.Equal(1, result.Checked);
        var saved = await db.Contracts.SingleAsync(c => c.Id == contract.Id);
        Assert.Equal("sent", saved.SigningStatus);
        Assert.NotNull(saved.SigningStatusCheckedAtUtc);
    }

    [Fact]
    public async Task Skips_contracts_without_a_document()
    {
        await using var db = TestDbContextFactory.Create();
        Seeded(db, 1, null);
        Seeded(db, 2, "");
        var tool = new Tool();

        var result = ValueOf(await Controller(db, tool).RefreshSigningStatus(default));

        Assert.Empty(tool.Looked);
        Assert.Equal(new(0, 2, 0), result);
    }

    [Fact]
    public async Task Does_not_check_a_completed_document_again()
    {
        await using var db = TestDbContextFactory.Create();
        Seeded(db, 1, "doc-1", "completed");
        Seeded(db, 2, "doc-2", "document.completed");
        var tool = new Tool();

        var result = ValueOf(await Controller(db, tool).RefreshSigningStatus(default));

        Assert.Empty(tool.Looked);
        Assert.Equal(2, result.Skipped);
    }

    [Fact]
    public async Task Keeps_checking_a_document_until_it_is_completed()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seeded(db, 1, "doc-1", "sent");
        var tool = new Tool { Statuses = { ["doc-1"] = "document.completed" } };

        await Controller(db, tool).RefreshSigningStatus(default);
        await Controller(db, tool).RefreshSigningStatus(default);

        Assert.Single(tool.Looked); // second run skipped it
        Assert.Equal("completed", (await db.Contracts.SingleAsync(c => c.Id == contract.Id)).SigningStatus);
    }

    [Fact]
    public async Task A_status_read_a_moment_ago_is_not_read_again_so_many_browsers_cannot_flood_the_tool()
    {
        await using var db = TestDbContextFactory.Create();
        var fresh = Seeded(db, 1, "doc-1", "sent");
        fresh.SigningStatusCheckedAtUtc = DateTime.UtcNow.AddSeconds(-10);
        var stale = Seeded(db, 2, "doc-2", "sent");
        stale.SigningStatusCheckedAtUtc = DateTime.UtcNow - ((IDocumentSigningProvider)new Tool()).StatusCheckInterval - TimeSpan.FromSeconds(5);
        db.SaveChanges();
        var tool = new Tool { Statuses = { ["doc-1"] = "document.viewed", ["doc-2"] = "document.viewed" } };

        var result = ValueOf(await Controller(db, tool).RefreshSigningStatus(default));

        Assert.Equal(["doc-2"], tool.Looked);
        Assert.Equal(new(1, 1, 0), result);
    }

    [Fact]
    public async Task A_deleted_contract_is_not_read()
    {
        await using var db = TestDbContextFactory.Create();
        var hidden = Seeded(db, 1, "doc-1");
        hidden.IsHidden = true;
        db.SaveChanges();
        var tool = new Tool();

        var result = ValueOf(await Controller(db, tool).RefreshSigningStatus(default));

        Assert.Empty(tool.Looked);
        Assert.Equal(new(0, 0, 0), result);
    }

    [Fact]
    public async Task A_document_the_tool_cannot_return_is_counted_and_does_not_stop_the_others()
    {
        await using var db = TestDbContextFactory.Create();
        var broken = Seeded(db, 1, "gone", "draft");
        var fine = Seeded(db, 2, "doc-2");
        var tool = new Tool { Statuses = { ["doc-2"] = "document.viewed" }, Missing = { "gone" } };

        var result = ValueOf(await Controller(db, tool).RefreshSigningStatus(default));

        Assert.Equal(new(1, 0, 1), result);
        Assert.Equal("draft", (await db.Contracts.SingleAsync(c => c.Id == broken.Id)).SigningStatus);
        Assert.Equal("viewed", (await db.Contracts.SingleAsync(c => c.Id == fine.Id)).SigningStatus);
    }

    [Fact]
    public async Task Is_unavailable_without_a_signing_tool()
    {
        await using var db = TestDbContextFactory.Create();
        Assert.Equal(503, StatusOf(await Controller(db, null).RefreshSigningStatus(default)));
    }

    [Fact]
    public async Task The_status_is_part_of_the_contract_dto()
    {
        await using var db = TestDbContextFactory.Create();
        Seeded(db, 1, "doc-1", "sent");

        var list = ValueOf(await ContractsControllerFactory.Create(db, new TestCurrentUser(), new Stor()).GetAll(null, default));

        Assert.Equal("sent", list.Single().SigningStatus);
    }
}
