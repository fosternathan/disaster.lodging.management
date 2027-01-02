using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.Extensions.Logging.Abstractions;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

/// <summary>The templates admins set up for each signing tool, and which one a contract's document is created from.</summary>
public class ContractTemplateTests
{
    private sealed class Tool : IDocumentSigningProvider, IDocumentSigningSettings
    {
        public string Name => SigningProviders.PandaDoc;
        public CreateSigningDocumentRequest? Created { get; private set; }
        public Task<DocumentSigningSettings> GetAsync(CancellationToken ct) => Task.FromResult(new DocumentSigningSettings("k", "Hotel"));
        public Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct) =>
            Task.FromResult(new SigningTemplateDetails(templateId, "T", ["Hotel"], [], ["Property"]));
        public Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct) => throw new NotSupportedException();
        public Task ArchiveDocumentAsync(string documentId, CancellationToken ct) => Task.CompletedTask;
        public Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct)
        {
            Created = request;
            return Task.FromResult(new SigningDocument("doc", request.Name, "draft", "https://x/doc"));
        }
    }

    private readonly ApplicationDbContext _db = TestDbContextFactory.Create();
    private readonly Tool _tool = new();

    private ContractTemplatesController Templates => new(_db);
    private ContractSigningController Signing => new(_db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, SigningTools.Of(_tool), _tool);

    private static UpsertContractTemplateDto Dto(string? provider = "pandadoc", string? templateId = " tpl ", string? usedFor = "cancellation", string? description = " Whole-stay cancellations ",
        params (string Field, string Value)[] map) => new(provider, templateId, "Cancellation form", description, usedFor, map.Select(m => new TemplateFieldMappingDto(m.Field, m.Value)).ToList());

    [Fact]
    public async Task A_template_is_added_changed_listed_by_tool_and_deleted()
    {
        var created = ((Microsoft.AspNetCore.Mvc.CreatedAtActionResult)(await Templates.Create(Dto(map: ("# of rooms", "Contract.Id")), default)).Result!).Value as ContractTemplateDto;
        Assert.Equal(("PandaDoc", "tpl", "Cancellation form", "Whole-stay cancellations", "Cancellation"),
            (created!.Provider, created.TemplateId, created.TemplateName, created.Description, created.UsedFor));
        Assert.Equal([new TemplateFieldMappingDto("# of rooms", "Contract.Id")], created.FieldMappings);

        var updated = ValueOf(await Templates.Update(created.Id, Dto(provider: "DocuSign", description: " "), default));
        Assert.Null(updated.Description);
        Assert.Empty(updated.FieldMappings);
        Assert.Empty(ValueOf(await Templates.GetAll("PandaDoc", default)));
        Assert.Single(ValueOf(await Templates.GetAll("docusign", default)));
        Assert.Single(ValueOf(await Templates.GetAll(null, default)));

        Assert.Equal(204, StatusOf(await Templates.Delete(created.Id, default)));
        Assert.Equal(404, StatusOf(await Templates.Delete(created.Id, default)));
        Assert.Equal(404, StatusOf(await Templates.Update(created.Id, Dto(), default)));
    }

    public static TheoryData<UpsertContractTemplateDto, string> Invalid => new()
    {
        { Dto(provider: "Other"), "Provider must be one of" },
        { Dto(provider: null), "Provider must be one of" },
        { Dto(templateId: " "), "Template is required" },
        { Dto(templateId: new string('x', 201)), "Template can be up to 200" },
        { Dto(description: new string('x', 501)), "Description can be up to 500" },
        { Dto(usedFor: "Draft"), "Used for must be one of" },
        { Dto(map: ("Lodging", "Hotel.Nope")), "is not one of the app's fields" },
    };

    [Theory]
    [MemberData(nameof(Invalid))]
    public async Task A_template_that_is_not_valid_is_refused(UpsertContractTemplateDto dto, string expected)
    {
        var result = await Templates.Create(dto, default);

        Assert.Equal(400, StatusOf(result));
        Assert.Contains(expected, MessageOf(result));
        Assert.Empty(_db.ContractTemplates);
    }

    [Theory]
    [InlineData(nameof(ContractTemplatesController.GetAll))]
    [InlineData(nameof(ContractTemplatesController.Create))]
    [InlineData(nameof(ContractTemplatesController.Update))]
    [InlineData(nameof(ContractTemplatesController.Delete))]
    public async Task Templates_are_admin_only(string action)
    {
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(ContractTemplatesController), action);
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(ContractSigningController), nameof(ContractSigningController.GetSigningTemplates));
    }

    private Contract Contract(int version, string action) =>
        SigningSeed.ContractWithRequest(_db, Seed.DisasterResponse(_db), Seed.Hotel(_db), version: version, action: action);

    [Theory]
    [InlineData(0, LodgingRequestActionType.New, "new")]
    [InlineData(0, LodgingRequestActionType.Cancellation, "new")]
    [InlineData(1, LodgingRequestActionType.Cancellation, "cancel")]
    [InlineData(1, LodgingRequestActionType.Extension, "any")] // none of its own, so the one for any amendment
    [InlineData(1, LodgingRequestActionType.New, "modify")]
    public async Task The_template_follows_what_the_contract_is(int version, string action, string expected)
    {
        SigningSeed.Templates(_db, "PandaDoc", "new", "any");
        SigningSeed.Template(_db, "PandaDoc", "cancel", ContractTemplateUse.Cancellation);
        SigningSeed.Template(_db, "PandaDoc", "modify", ContractTemplateUse.Modification);
        SigningSeed.Template(_db, "DocuSign", "other-tool", ContractTemplateUse.Extension);
        var contract = Contract(version, action);

        var options = ValueOf(await Signing.GetSigningTemplates(contract.Id, default));
        ValueOf(await Signing.CreateSigningDocument(contract.Id, null, default));

        Assert.Equal(expected, options.Templates.Single(t => t.Id == options.SuggestedId).TemplateId);
        Assert.Equal(4, options.Templates.Count);
        Assert.Equal(expected, _tool.Created!.TemplateId);
    }

    [Fact]
    public async Task With_several_that_fit_one_must_be_chosen_and_its_own_mapping_is_used()
    {
        SigningSeed.Template(_db, "PandaDoc", "short", ContractTemplateUse.New, "Property = Hotel.Phone");
        var chosen = SigningSeed.Template(_db, "PandaDoc", "long", ContractTemplateUse.New, "Property = Hotel.Name");
        var contract = Contract(0, LodgingRequestActionType.New);

        Assert.Null(ValueOf(await Signing.GetSigningTemplates(contract.Id, default)).SuggestedId);
        var refused = await Signing.CreateSigningDocument(contract.Id, null, default);
        Assert.Equal(400, StatusOf(refused));
        Assert.Contains("More than one PandaDoc template", MessageOf(refused));
        Assert.Equal(400, StatusOf(await Signing.CreateSigningDocument(contract.Id, new(null, ContractTemplateId: 999), default)));

        ValueOf(await Signing.CreateSigningDocument(contract.Id, new(null, ContractTemplateId: chosen.Id), default));
        Assert.Equal("long", _tool.Created!.TemplateId);
        Assert.Equal("Test Hotel", _tool.Created.Fields!["Property"]);
    }

    [Fact]
    public void Every_listed_value_has_a_unique_name_a_label_and_a_group()
    {
        var signing = new SigningController(SigningTools.Of(_tool), _db, NullLogger<SigningController>.Instance);

        var values = ValueOf(signing.GetValues());

        Assert.Equal(values.Count, values.Select(v => v.Name).Distinct().Count());
        Assert.All(values, v => Assert.False(string.IsNullOrWhiteSpace(v.Label) || string.IsNullOrWhiteSpace(v.Group)));
        Assert.All(values, v => Assert.Contains(v.Name, ContractSigningTokens.ValueNames)); // each can really be filled
        foreach (var group in new[] { "Contract", "Contract Hotel", "Hotel", "Lodging Request" }) Assert.Contains(values, v => v.Group == group);
    }
}
