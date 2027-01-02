using Microsoft.Extensions.Configuration;
using LodgingOps.Domain.Secrets;
using System.Net;
using System.Text;
using System.Text.Json;
using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Secrets;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using LodgingOps.Signing.PandaDoc;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.EntityFrameworkCore;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class PandaDocSigningProviderTests
{
    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public List<(HttpRequestMessage Request, string Body)> Calls { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls.Add((request, request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(ct)));
            return respond(request);
        }
    }

    private sealed class FixedSettings(string apiKey = "key-123") : IDocumentSigningSettings
    {
        public Task<DocumentSigningSettings> GetAsync(CancellationToken ct) => Task.FromResult(new DocumentSigningSettings(apiKey, "Hotel"));
    }

    private static HttpResponseMessage Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static PandaDocSigningProvider Provider(StubHandler handler, string apiKey = "key-123") =>
        new(new HttpClient(handler), new FixedSettings(apiKey));

    [Fact]
    public async Task Archiving_a_document_deletes_it_with_the_api_key_and_a_missing_one_is_fine()
    {
        var handler = new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.NoContent));
        await Provider(handler).ArchiveDocumentAsync("abc 1", default);

        var call = Assert.Single(handler.Calls).Request;
        Assert.Equal(HttpMethod.Delete, call.Method);
        Assert.EndsWith("documents/abc%201", call.RequestUri!.AbsoluteUri);
        Assert.Equal("key-123", call.Headers.Authorization!.Parameter);

        await Provider(new StubHandler(_ => Json("{}", HttpStatusCode.NotFound))).ArchiveDocumentAsync("gone", default);
        var ex = await Assert.ThrowsAsync<DocumentSigningException>(() =>
            Provider(new StubHandler(_ => Json("{}", HttpStatusCode.Forbidden))).ArchiveDocumentAsync("x", default));
        Assert.DoesNotContain("key-123", ex.Message);
    }

    [Fact]
    public async Task Templates_are_listed_with_the_api_key_header()
    {
        var handler = new StubHandler(_ => Json("""{"results":[{"id":"t1","name":"Hotel Contract"},{"id":"t2"}]}"""));

        var templates = await Provider(handler).ListTemplatesAsync(default);

        Assert.Equal([new SigningTemplate("t1", "Hotel Contract"), new SigningTemplate("t2", "t2")], templates);
        var request = handler.Calls.Single().Request;
        Assert.Equal("https://api.pandadoc.com/public/v1/templates?count=100", request.RequestUri!.ToString());
        Assert.Equal("API-Key key-123", request.Headers.Authorization!.ToString());
    }

    [Fact]
    public async Task Every_page_of_templates_is_read()
    {
        static string Page(int count) => $$"""{"results":[{{string.Join(",", Enumerable.Range(0, count).Select(i => $$"""{"id":"t{{i}}"}"""))}}]}""";
        var handler = new StubHandler(r => Json(Page(r.RequestUri!.Query.Contains("page=2") ? 3 : 100)));

        Assert.Equal(103, (await Provider(handler).ListTemplatesAsync(default)).Count);
        Assert.Equal(2, handler.Calls.Count);
    }

    [Fact]
    public async Task Every_field_is_described_with_its_role_and_whether_it_can_be_filled()
    {
        var handler = new StubHandler(_ => Json("""
            {"id":"t","name":"T","tokens":[{"name":"Hotel.Name","value":"x"}],
             "fields":[{"field_id":"c1","merge_field":"IsExtension","type":"checkbox","value":false,"assigned_to":{"name":"Hotel"}},
                       {"field_id":"d1","merge_field":"","type":"dropdown"},{"field_id":"s1","type":"signature","value":{}}]}
            """));

        var fields = (await Provider(handler).GetTemplateDetailsAsync("t", default)).FieldDetails!;

        Assert.Equal([new("Hotel.Name", "token", HasDefault: true), new("IsExtension", "checkbox", "Hotel"),
            new("d1", "dropdown", Fillable: false), new SigningTemplateField("s1", "signature", Fillable: false)], fields);
    }

    [Fact]
    public async Task Template_details_list_the_roles_tokens_and_fields_to_match_against()
    {
        var handler = new StubHandler(_ => Json("""
            {"id":"t1","name":"Amendment","roles":[{"name":"Hotel"},{"name":"Organization"}],
             "tokens":[{"name":"Hotel.Name"},{"name":"Hotel.Name"},{"name":"Contract.Id"}],
             "fields":[{"name":"Dropdown","field_id":"SingleRoomTaxStatus","type":"dropdown"},
                       {"name":"DirectBilling","field_id":"DirectBillCheckBox","merge_field":"DirectBilling","type":"checkbox"},
                       {"name":"Signature","field_id":"signature_1","type":"signature"},{"name":"Text","field_id":"text_1","type":"text"},{}]}
            """));

        var details = await Provider(handler).GetTemplateDetailsAsync("t 1", default);

        Assert.Equal(["Hotel", "Organization"], details.Roles);
        Assert.Equal(["Hotel.Name", "Contract.Id"], details.Tokens); // de-duplicated
        // Only a field with a merge field can be filled through the API (by that name); one without is reported as unlinked;
        // signer-completed signature/date/text fields and unnamed entries are left out.
        Assert.Equal(["DirectBilling"], details.Fields);
        Assert.Equal(["SingleRoomTaxStatus"], details.UnlinkedFields);   // no merge field: the API cannot fill it
        Assert.EndsWith("templates/t%201/details", handler.Calls.Single().Request.RequestUri!.AbsolutePath.Replace("%20", "%20"));
    }

    [Fact]
    public async Task Documents_are_listed_with_a_search_and_open_in_the_pandadoc_app()
    {
        var handler = new StubHandler(_ => Json("""{"results":[{"id":"d 1","name":"Contract 1","status":"document.draft"}]}"""));

        var documents = await Provider(handler).ListDocumentsAsync(" Contract 1 ", default);

        var document = Assert.Single(documents);
        Assert.Equal("document.draft", document.Status);
        Assert.Equal("https://app.pandadoc.com/a/#/documents/d%201", document.WebUrl);
        Assert.Contains("q=Contract%201", handler.Calls.Single().Request.RequestUri!.Query);
    }

    [Fact]
    public async Task A_document_is_fetched_by_id()
    {
        var handler = new StubHandler(_ => Json("""{"id":"abc","name":"N","status":"document.sent"}"""));

        var document = await Provider(handler).GetDocumentAsync("abc", default);

        Assert.Equal(new SigningDocument("abc", "N", "document.sent", "https://app.pandadoc.com/a/#/documents/abc"), document);
        Assert.EndsWith("documents/abc", handler.Calls.Single().Request.RequestUri!.AbsolutePath);
    }

    [Fact]
    public async Task Creating_from_a_template_posts_the_template_recipients_tokens_and_fields()
    {
        var handler = new StubHandler(_ => Json("""{"id":"new1","name":"Doc","status":"document.uploaded"}""", HttpStatusCode.Created));

        var created = await Provider(handler).CreateDocumentFromTemplateAsync(new CreateSigningDocumentRequest(
            "tpl-9", "Doc", [new SigningRecipient("h@hotel.com", "Pat", "Lee", "Hotel")], new Dictionary<string, string> { ["Hotel.Name"] = "Inn" },
            new Dictionary<string, string> { ["Rooms"] = "3" }), default);

        Assert.Equal("new1", created.Id);
        var (request, body) = handler.Calls.Single();
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.EndsWith("/documents", request.RequestUri!.AbsolutePath);
        using var json = JsonDocument.Parse(body);
        var root = json.RootElement;
        Assert.Equal("tpl-9", root.GetProperty("template_uuid").GetString());
        Assert.Equal("Doc", root.GetProperty("name").GetString());
        var recipient = root.GetProperty("recipients")[0];
        Assert.Equal("h@hotel.com", recipient.GetProperty("email").GetString());
        Assert.Equal("Pat", recipient.GetProperty("first_name").GetString());
        Assert.Equal("Hotel", recipient.GetProperty("role").GetString());
        var token = root.GetProperty("tokens")[0];
        Assert.Equal("Hotel.Name", token.GetProperty("name").GetString());
        Assert.Equal("Inn", token.GetProperty("value").GetString());
        Assert.Equal("3", root.GetProperty("fields").GetProperty("Rooms").GetProperty("value").GetString());
    }


    [Fact]
    public async Task Checkbox_fields_are_sent_as_true_or_false_and_text_fields_as_text()
    {
        var handler = new StubHandler(_ => Json("""{"id":"n","name":"D","status":"document.uploaded"}"""));

        await Provider(handler).CreateDocumentFromTemplateAsync(new CreateSigningDocumentRequest(
            "t", "D", [], new Dictionary<string, string>(),
            new Dictionary<string, string> { ["DirectBilling"] = "Yes", ["CreditCardBilling"] = "No", ["Text"] = "Yes" },
            new HashSet<string> { "DirectBilling", "CreditCardBilling" }), default);

        using var json = JsonDocument.Parse(handler.Calls.Single().Body);
        var fields = json.RootElement.GetProperty("fields");
        Assert.Equal(JsonValueKind.True, fields.GetProperty("DirectBilling").GetProperty("value").ValueKind);
        Assert.Equal(JsonValueKind.False, fields.GetProperty("CreditCardBilling").GetProperty("value").ValueKind);
        Assert.Equal("Yes", fields.GetProperty("Text").GetProperty("value").GetString());
    }

    [Fact]
    public async Task Template_details_report_defaulted_tokens_and_checkbox_fields()
    {
        var handler = new StubHandler(_ => Json("""
            {"id":"t","name":"T","roles":[],
             "tokens":[{"name":"RedCrossPhone","value":"555-0100"},{"name":"HotelAddress","value":""},{"name":"Other"}],
             "fields":[{"name":"Checkbox","field_id":"x1","merge_field":"IsExtension","type":"checkbox"},{"name":"Text","field_id":"text_1","type":"text"}]}
            """));

        var details = await Provider(handler).GetTemplateDetailsAsync("t", default);

        Assert.Equal(["RedCrossPhone"], details.DefaultedTokens);
        Assert.Equal(["IsExtension"], details.BooleanFields);
    }
    [Fact]
    public async Task A_missing_api_key_fails_before_any_request_is_made()
    {
        var handler = new StubHandler(_ => Json("{}"));

        var ex = await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(handler, apiKey: "").ListTemplatesAsync(default));

        Assert.Equal("The Document Signing API key has not been set.", ex.Message);
        Assert.Empty(handler.Calls);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, """{"detail":"bad key"}""", "PandaDoc rejected the API key: bad key")]
    [InlineData(HttpStatusCode.NotFound, "", "PandaDoc could not find that template or document.")]
    [InlineData(HttpStatusCode.TooManyRequests, "{}", "PandaDoc rate limit reached; try again shortly.")]
    [InlineData(HttpStatusCode.BadRequest, """{"info":{"message":"role missing"}}""", "PandaDoc returned an error (400): role missing")]
    public async Task Failed_calls_become_readable_errors_without_the_api_key(HttpStatusCode status, string body, string expected)
    {
        var handler = new StubHandler(_ => Json(body, status));

        var ex = await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(handler).ListTemplatesAsync(default));

        Assert.Equal(expected, ex.Message);
        Assert.DoesNotContain("key-123", ex.Message);
    }

    [Fact]
    public async Task An_unreachable_service_is_reported()
    {
        var handler = new StubHandler(_ => throw new HttpRequestException("boom"));

        var ex = await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(handler).ListTemplatesAsync(default));

        Assert.Equal("Unable to reach PandaDoc.", ex.Message);
    }

    [Fact]
    public async Task An_unreadable_response_is_reported()
    {
        var handler = new StubHandler(_ => Json("not json"));

        await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(handler).ListTemplatesAsync(default));
    }
}

public class DocumentSigningSettingsTests
{
    private static async Task<SettingsDocumentSigningSettings> Reader(IConfiguration config, params (string Key, string Value)[] settings)
    {
        var db = TestDbContextFactory.Create();
        foreach (var (key, value) in settings) db.AppSettings.Add(new AppSetting { Key = key, Value = value });
        await db.SaveChangesAsync();
        return new SettingsDocumentSigningSettings(db, config);
    }

    [Fact]
    public async Task The_api_key_falls_back_to_configuration_and_the_role_to_Hotel()
    {
        var config = TestConfiguration.Of((AppSecrets.DocumentSigningApiKey, " k "));

        Assert.Equal(new DocumentSigningSettings("k", "Hotel"), await (await Reader(config)).GetAsync(default));
    }

    [Fact]
    public async Task An_api_key_saved_on_the_Settings_page_wins_over_configuration()
    {
        var config = TestConfiguration.Of((AppSecrets.DocumentSigningApiKey, "old"));

        Assert.Equal("new", (await (await Reader(config, (AppSettingKeys.PandaDocApiKey, "new"))).GetAsync(default)).ApiKey);
    }

    [Fact]
    public async Task A_placeholder_api_key_is_read_as_not_set()
    {
        var config = TestConfiguration.Of((AppSecrets.DocumentSigningApiKey, AppSecrets.Placeholder));

        Assert.Equal(string.Empty, (await (await Reader(config)).GetAsync(default)).ApiKey);
    }

    [Fact]
    public async Task The_recipient_role_is_read_from_settings()
    {
        var settings = await (await Reader(TestConfiguration.Of(), (AppSettingKeys.DocumentSigningRecipientRole, "Vendor"))).GetAsync(default);

        Assert.Equal("Vendor", settings.RecipientRole);
    }
}

public class ContractSigningDocumentTests
{
    private sealed class FakeSigning : IDocumentSigningProvider, IDocumentSigningSettings
    {
        public string Name => "FakeSign";
        public string? Archived { get; private set; }
        public Task ArchiveDocumentAsync(string documentId, CancellationToken ct = default) { if (ArchiveFailure is not null) throw ArchiveFailure; Archived = documentId; return Task.CompletedTask; }
        public Exception? ArchiveFailure { get; set; }
        public string ContractTemplateId { get; set; } = "default-tpl";
        public string AmendmentTemplateId { get; set; } = "amend-tpl";
        public Exception? Failure { get; set; }
        public CreateSigningDocumentRequest? Created { get; private set; }
        public SigningTemplateDetails? Template { get; set; }

        public Task<DocumentSigningSettings> GetAsync(CancellationToken ct) => Task.FromResult(new DocumentSigningSettings("k", "Hotel"));

        public Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct) =>
            Failure is null ? Task.FromResult<IReadOnlyList<SigningTemplate>>([new("t1", "Template")]) : throw Failure;

        public Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct) =>
            Failure is null ? Task.FromResult(Template ?? new SigningTemplateDetails(templateId, "T", ["Hotel"], [], [])) : throw Failure;

        public Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct) =>
            Failure is null ? Task.FromResult<IReadOnlyList<SigningDocument>>([new("d1", "Doc", "draft", "https://sign.example/d1")]) : throw Failure;

        public Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct) =>
            Failure is null ? Task.FromResult(new SigningDocument(documentId, "Doc", "draft", "https://sign.example/" + documentId)) : throw Failure;

        public Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct)
        {
            if (Failure is not null) throw Failure;
            Created = request;
            return Task.FromResult(new SigningDocument("doc-77", request.Name, "document.uploaded", "https://sign.example/doc-77"));
        }
    }

    private static ContractSigningController Controller(ApplicationDbContext db, FakeSigning? signing, AppRole role = AppRole.Admin)
    {
        if (signing is not null && !db.ContractTemplates.Any()) SigningSeed.Templates(db, signing.Name, signing.ContractTemplateId, signing.AmendmentTemplateId);
        return new(db, new TestCurrentUser(role), NullLogger<ContractSigningController>.Instance, SigningTools.Of(signing), signing);
    }

    private sealed class NullStorage : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult("x");
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    private static Contract SeedContract(ApplicationDbContext db, ContractStatus status = ContractStatus.Draft, string? contactEmail = "pat@hotel.com", string? contactName = "Pat Lee Jr")
    {
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        hotel.ContactEmail = contactEmail;
        hotel.ContactName = contactName;
        db.SaveChanges();
        return SigningSeed.ContractWithRequest(db, dr, hotel, status: status);
    }

    [Fact]
    public async Task Only_admins_can_create_a_signing_document()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SeedContract(db);

        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(ContractSigningController), nameof(ContractSigningController.CreateSigningDocument));
    }

    [Fact]
    public async Task A_missing_contract_is_not_found_and_missing_signing_services_are_unavailable()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SeedContract(db);

        Assert.Equal(404, StatusOf(await Controller(db, new FakeSigning()).CreateSigningDocument(999, null, default)));
        Assert.Equal(503, StatusOf(await Controller(db, null).CreateSigningDocument(contract.Id, null, default)));
    }

    [Fact]
    public async Task Creating_fills_the_template_records_the_id_and_adds_an_admin_only_link()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SeedContract(db);
        var signing = new FakeSigning();

        var result = ValueOf(await Controller(db, signing).CreateSigningDocument(contract.Id, null, default));

        Assert.Equal(new SigningDocumentDto("doc-77", "Contract for Emergency Disaster Lodging R-1", "document.uploaded", "https://sign.example/doc-77"), result);
        var saved = await db.Contracts.Include(c => c.Links).SingleAsync();
        Assert.Equal("doc-77", saved.EnvelopeId);
        Assert.Equal(ContractStatus.Draft, saved.Status);
        var link = Assert.Single(saved.Links);
        Assert.Equal("FakeSign", link.Name);
        Assert.Equal("https://sign.example/doc-77", link.Url);
        Assert.True(link.AdminOnly);

        Assert.Equal("default-tpl", signing.Created!.TemplateId);
        Assert.Equal("Test Hotel", signing.Created.Tokens["Hotel.Name"]);
        Assert.Equal("3", signing.Created.Tokens["Rooms.Single.Count"]);
        var recipient = Assert.Single(signing.Created.Recipients);
        Assert.Equal(new SigningRecipient("pat@hotel.com", "Pat", "Lee Jr", "Hotel"), recipient);
    }

    [Fact]
    public async Task The_admin_only_link_is_hidden_from_non_admins()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SeedContract(db);
        await Controller(db, new FakeSigning()).CreateSigningDocument(contract.Id, null, default);

        var asAdmin = ValueOf(await ContractsControllerFactory.Create(db, new TestCurrentUser(AppRole.Admin), new NullStorage()).GetById(contract.Id, default));
        var asEditor = ValueOf(await ContractsControllerFactory.Create(db, new TestCurrentUser(AppRole.FullAccess), new NullStorage()).GetById(contract.Id, default));

        Assert.Single(asAdmin.Links);
        Assert.Empty(asEditor.Links);
    }

    [Fact]
    public async Task A_chosen_template_overrides_the_default_and_no_contact_means_no_recipients()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SeedContract(db, contactEmail: null);
        var signing = new FakeSigning();

        await Controller(db, signing).CreateSigningDocument(contract.Id, new CreateSigningDocumentDto(" other-tpl "), default);

        Assert.Equal("other-tpl", signing.Created!.TemplateId);
        Assert.Empty(signing.Created.Recipients);
    }

    [Fact]
    public async Task Without_a_chosen_or_default_template_the_request_is_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SeedContract(db);

        var result = await Controller(db, new FakeSigning { ContractTemplateId = "" }).CreateSigningDocument(contract.Id, null, default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal("No FakeSign template is set up for a new contract. Add one under Signing Provider on the Settings page.", MessageOf(result));
        Assert.Null((await db.Contracts.SingleAsync()).EnvelopeId);
    }

    [Fact]
    public async Task An_amendment_version_uses_the_amendment_template_and_the_initial_contract_uses_the_contract_template()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var initial = SigningSeed.ContractWithRequest(db, dr, hotel, contractId: 1, version: 0);
        var amendment = SigningSeed.ContractWithRequest(db, dr, hotel, contractId: 1, version: 1);
        var signing = new FakeSigning();

        await Controller(db, signing).CreateSigningDocument(initial.Id, null, default);
        Assert.Equal("default-tpl", signing.Created!.TemplateId);

        await Controller(db, signing).CreateSigningDocument(amendment.Id, null, default);
        Assert.Equal("amend-tpl", signing.Created!.TemplateId);
    }

    [Fact]
    public async Task An_amendment_without_an_amendment_template_is_rejected_even_if_the_contract_template_is_set()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var amendment = SigningSeed.ContractWithRequest(db, dr, Seed.Hotel(db), version: 1);

        var result = await Controller(db, new FakeSigning { AmendmentTemplateId = "" }).CreateSigningDocument(amendment.Id, null, default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal("No FakeSign template is set up for a modification. Add one under Signing Provider on the Settings page.", MessageOf(result));
    }

    [Fact]
    public async Task A_contract_that_already_has_a_document_or_is_past_draft_conflicts()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SeedContract(db);
        var controller = Controller(db, new FakeSigning());
        await controller.CreateSigningDocument(contract.Id, null, default);

        Assert.Equal(409, StatusOf(await controller.CreateSigningDocument(contract.Id, null, default)));

        contract.Status = ContractStatus.Sent;
        await db.SaveChangesAsync();
        Assert.Equal(409, StatusOf(await controller.CreateSigningDocument(contract.Id, null, default)));
    }

    [Fact]
    public async Task A_provider_failure_is_recorded_on_the_contract_and_a_retry_clears_it()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SeedContract(db);
        var signing = new FakeSigning { Failure = new DocumentSigningException("PandaDoc rejected the API key.") };

        var failed = await Controller(db, signing).CreateSigningDocument(contract.Id, null, default);

        Assert.Equal(502, StatusOf(failed));
        Assert.Equal("PandaDoc rejected the API key.", MessageOf(failed));
        var saved = await db.Contracts.Include(c => c.Links).SingleAsync();
        Assert.Equal(ContractStatus.Error, saved.Status);
        Assert.Equal("PandaDoc rejected the API key.", saved.ErrorMessage);
        Assert.Empty(saved.Links);

        signing.Failure = null;
        ValueOf(await Controller(db, signing).CreateSigningDocument(contract.Id, null, default));
        saved = await db.Contracts.Include(c => c.Links).SingleAsync();
        Assert.Equal(ContractStatus.Draft, saved.Status);
        Assert.Null(saved.ErrorMessage);
        Assert.Single(saved.Links);
    }

    [Fact]
    public void Tokens_describe_the_contract_for_the_template()
    {
        var contract = new Contract
        {
            ContractId = 12,
            Version = 1,
            StartDate = new DateOnly(2026, 11, 1),
            EndDate = new DateOnly(2026, 11, 5),
            SingleRoomCount = 2,
            SingleRoomRate = 99.5m,
            ArePetsAllowed = true,
            Hotel = new Hotel { Name = "Inn", City = "Austin", StateCode = "TX", ZipCode = "78701" },
            DisasterResponse = new DisasterResponse { DrNumber = 5, FiscalYear = 2026, Name = "Floods" },
        };

        var tokens = ContractSigningTokens.Build(contract);

        Assert.Equal("12", tokens["Contract.Id"]);
        Assert.Equal("11/01/2026", tokens["Contract.StartDate"]);
        Assert.Equal("4", tokens["Contract.Nights"]);
        Assert.Equal("99.50", tokens["Rooms.Single.Rate"]);
        Assert.Equal("Austin, TX 78701", tokens["Hotel.CityStateZip"]);
        Assert.Equal("5-26", tokens["DisasterResponse.Number"]);
        Assert.Equal("Yes", tokens["Pets.Allowed"]);
        Assert.Equal("Contract for Emergency Disaster Lodging Amendment", ContractSigningTokens.DocumentName(contract)); // no request attached here
    }

    [Fact]
    public async Task The_signing_endpoints_are_admin_only_and_map_provider_failures_to_bad_gateway()
    {
        var signing = new FakeSigning();
        var admin = new SigningController(SigningTools.Of(signing), TestDbContextFactory.Create(), Microsoft.Extensions.Logging.Abstractions.NullLogger<SigningController>.Instance);

        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(SigningController), nameof(SigningController.GetTemplates));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(SigningController), nameof(SigningController.GetDocuments));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(SigningController), nameof(SigningController.GetDocument));

        Assert.Equal("t1", Assert.Single(ValueOf(await admin.GetTemplates(null, default))).Id);
        Assert.Equal("https://sign.example/d1", Assert.Single(ValueOf(await admin.GetDocuments("x", default))).Url);
        Assert.Equal("d9", ValueOf(await admin.GetDocument("d9", default)).Id);

        signing.Failure = new DocumentSigningException("down");
        Assert.Equal(502, StatusOf(await admin.GetTemplates(null, default)));
        Assert.Equal(502, StatusOf(await admin.GetDocuments(null, default)));
        Assert.Equal(502, StatusOf(await admin.GetDocument("d1", default)));
    }
}

public class SigningDocumentWarningsTests
{
    private static readonly SigningRecipient Hotel = new("h@hotel.com", null, null, "Hotel");
    private static readonly Dictionary<string, string> Tokens = new() { ["Hotel.Name"] = "Inn", ["Contract.Id"] = "1" };

    [Fact]
    public void A_clean_match_has_no_warnings()
    {
        var template = new SigningTemplateDetails("t", "T", ["Hotel"], ["hotel.name", "Contract.Id"], []);

        Assert.Empty(SigningDocumentChecks.Warnings(template, Tokens, [Hotel], "Hotel"));
    }

    [Fact]
    public void A_hotel_without_a_contact_email_is_reported_even_when_the_template_cannot_be_read()
    {
        var warning = Assert.Single(SigningDocumentChecks.Warnings(null, Tokens, [], "Hotel"));

        Assert.Contains("no contact email", warning);
    }

    [Fact]
    public void A_role_the_template_does_not_have_and_unfilled_tokens_are_named()
    {
        var template = new SigningTemplateDetails("t", "T", ["Vendor"], ["Hotel Name", "Amendment.Table"], ["Signature"]);

        var warnings = SigningDocumentChecks.Warnings(template, Tokens, [Hotel], "Hotel");

        Assert.Equal(3, warnings.Count);
        Assert.Contains("no recipient role named 'Hotel' (it has: Vendor)", warnings[0]);
        Assert.EndsWith("for them: Amendment.Table.", warnings[1]); // "Hotel Name" matched Hotel.Name loosely
        Assert.Contains("fields were left blank", warnings[2]);
        Assert.Contains("Signature", warnings[2]);
    }

    [Fact]
    public async Task Creating_returns_the_warnings_and_still_creates_the_document()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = SigningSeed.ContractWithRequest(db, dr, Seed.Hotel(db)); // the hotel has no contact email
        var signing = new ThrowingDetails { Template = new SigningTemplateDetails("t", "T", ["Hotel"], ["Missing.Token"], []) };
        SigningSeed.Templates(db, signing.Name, "t", "a");
        var controller = new ContractSigningController(db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, SigningTools.Of(signing), signing);

        var result = ValueOf(await controller.CreateSigningDocument(contract.Id, null, default));

        Assert.Equal("doc-1", result.Id);
        Assert.Equal(2, result.Warnings!.Count);
        Assert.Contains(result.Warnings, w => w.Contains("no contact email"));
        Assert.Contains(result.Warnings, w => w.Contains("Missing.Token"));
    }

    [Fact]
    public async Task A_template_that_cannot_be_read_does_not_stop_creation()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SigningSeed.ContractWithRequest(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var signing = new ThrowingDetails();
        SigningSeed.Templates(db, signing.Name, "t", "a");
        var controller = new ContractSigningController(db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, SigningTools.Of(signing), signing);

        Assert.Equal("doc-1", ValueOf(await controller.CreateSigningDocument(contract.Id, null, default)).Id);
    }

    private sealed class NullStorage : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult("x");
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class ThrowingDetails : IDocumentSigningProvider, IDocumentSigningSettings
    {
        public string Name => "X";
        public string? Archived { get; private set; }
        public Task ArchiveDocumentAsync(string documentId, CancellationToken ct = default) { if (ArchiveFailure is not null) throw ArchiveFailure; Archived = documentId; return Task.CompletedTask; }
        public Exception? ArchiveFailure { get; set; }
        public Task<DocumentSigningSettings> GetAsync(CancellationToken ct) => Task.FromResult(new DocumentSigningSettings("k", "Hotel"));
        public Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct) => throw new NotSupportedException();
        public SigningTemplateDetails? Template { get; set; }
        public Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct) =>
            Template is null ? throw new DocumentSigningException("nope") : Task.FromResult(Template);
        public Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct) =>
            Task.FromResult(new SigningDocument("doc-1", request.Name, "draft", "https://x/doc-1"));
    }
}

public class SigningValueMatcherTests
{
    private static readonly Dictionary<string, string> Values = new() { ["Hotel.Name"] = "Inn", ["Contract.StartDate"] = "11/01/2026" };

    [Theory]
    [InlineData("Hotel.Name")]
    [InlineData("Hotel Name")]
    [InlineData("hotel_name")]
    [InlineData("[HOTEL-NAME]")]
    public void Names_match_regardless_of_case_spacing_and_punctuation(string templateName)
    {
        var matched = SigningValueMatcher.Match([templateName], Values);

        Assert.Equal("Inn", matched[templateName]); // keyed by the template's own spelling
    }

    [Fact]
    public void Names_without_a_value_are_not_matched()
    {
        Assert.Empty(SigningValueMatcher.Match(["Signature", "Hotel.Phone"], Values));
    }
}

public class TemplateFillingTests
{
    private sealed class Recording : IDocumentSigningProvider, IDocumentSigningSettings
    {
        public CreateSigningDocumentRequest? Request { get; private set; }
        public SigningTemplateDetails? Template { get; set; }
        public string Name => "X";
        public string? Archived { get; private set; }
        public Task ArchiveDocumentAsync(string documentId, CancellationToken ct = default) { if (ArchiveFailure is not null) throw ArchiveFailure; Archived = documentId; return Task.CompletedTask; }
        public Exception? ArchiveFailure { get; set; }
        public Task<DocumentSigningSettings> GetAsync(CancellationToken ct) => Task.FromResult(new DocumentSigningSettings("k", "Hotel"));
        public Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct) =>
            Template is null ? throw new DocumentSigningException("n/a") : Task.FromResult(Template);
        public Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct)
        {
            Request = request;
            return Task.FromResult(new SigningDocument("d1", request.Name, "draft", "https://x"));
        }
    }

    private sealed class Stor : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult("x");
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    [Fact]
    public async Task Template_variables_and_fields_are_filled_by_their_own_names()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SigningSeed.ContractWithRequest(db, Seed.DisasterResponse(db), Seed.Hotel(db), singleRooms: 3);
        var signing = new Recording
        {
            Template = new SigningTemplateDetails("t", "T", ["Hotel"], ["Hotel Name", "Start Date"], ["Rooms Single Count", "Signature"]),
        };
        SigningSeed.Templates(db, signing.Name, "t", "a");
        var controller = new ContractSigningController(db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, SigningTools.Of(signing), signing);

        ValueOf(await controller.CreateSigningDocument(contract.Id, null, default));

        var request = signing.Request!;
        Assert.Equal("Test Hotel", request.Tokens["Hotel Name"]);              // the template's spelling
        Assert.Equal("11/01/2026", request.Tokens["Start Date"]);
        Assert.Equal("Test Hotel", request.Tokens["Hotel.Name"]);              // the app's own names are still sent
        Assert.Equal(new Dictionary<string, string> { ["Rooms Single Count"] = "3" }, request.Fields);
    }


    [Fact]
    public async Task Generating_an_amendment_compares_it_with_the_previous_version_of_the_same_contract()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        SigningSeed.ContractWithRequest(db, dr, hotel, contractId: 1, version: 0, singleRooms: 5);
        var amendment = SigningSeed.ContractWithRequest(db, dr, hotel, contractId: 1, version: 1, singleRooms: 3, action: LodgingRequestActionType.Cancellation);
        var signing = new Recording();
        SigningSeed.Templates(db, signing.Name, "t", "a");
        var controller = new ContractSigningController(db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, SigningTools.Of(signing), signing);

        ValueOf(await controller.CreateSigningDocument(amendment.Id, null, default));

        Assert.Equal("2 Single Rooms", signing.Request!.Tokens["CancelRooms"]); // 5 before - 3 now
        Assert.Equal("Yes", signing.Request.Tokens["IsPartialCancellation"]);
    }
    [Fact]
    public async Task When_the_template_cannot_be_read_the_apps_own_names_are_sent_and_no_fields()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SigningSeed.ContractWithRequest(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var signing = new Recording();
        SigningSeed.Templates(db, signing.Name, "t", "a");
        var controller = new ContractSigningController(db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, SigningTools.Of(signing), signing);

        ValueOf(await controller.CreateSigningDocument(contract.Id, null, default));

        Assert.Equal("Test Hotel", signing.Request!.Tokens["Hotel.Name"]);
        Assert.Null(signing.Request.Fields);
    }
}

public class SigningValueMatcherGroupTests
{
    private static readonly Dictionary<string, string> Values = new()
    {
        ["Contract.StartDate"] = "11/01/2026",
        ["Hotel.Name"] = "Inn",
        ["DisasterResponse.Name"] = "Floods",
    };

    [Fact]
    public void A_name_without_its_group_matches_when_it_is_unambiguous()
    {
        Assert.Equal("11/01/2026", SigningValueMatcher.Match(["Start Date"], Values)["Start Date"]);
    }

    [Fact]
    public void A_name_without_its_group_is_not_matched_when_two_values_share_it()
    {
        Assert.Empty(SigningValueMatcher.Match(["Name"], Values));
    }
}

public class RemoveSigningDocumentTests
{
    private sealed class Stor : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult("x");
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class Archiver : IDocumentSigningProvider
    {
        public string Name => "fake";
        public string? Archived { get; private set; }
        public Exception? Failure { get; set; }
        public Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct) => throw new NotSupportedException();
        public Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct) => throw new NotSupportedException();
        public Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct) => throw new NotSupportedException();
        public Task ArchiveDocumentAsync(string documentId, CancellationToken ct)
        {
            if (Failure is not null) throw Failure;
            Archived = documentId;
            return Task.CompletedTask;
        }
    }

    private static ContractSigningController Controller(ApplicationDbContext db, AppRole role = AppRole.Admin, Archiver? tool = null) =>
        new(db, new TestCurrentUser(role), NullLogger<ContractSigningController>.Instance, SigningTools.Of(tool ?? new Archiver()), null);

    private static Contract WithDocument(ApplicationDbContext db, ContractStatus status = ContractStatus.Draft)
    {
        var contract = SigningSeed.ContractWithRequest(db, Seed.DisasterResponse(db), Seed.Hotel(db), status: status);
        contract.EnvelopeId = "abc123";
        contract.ErrorMessage = status == ContractStatus.Error ? "boom" : null;
        db.ContractLinks.Add(new ContractLink { ContractId = contract.Id, Name = "PandaDoc", Url = "https://app.pandadoc.com/a/#/documents/abc123", AdminOnly = true });
        db.ContractLinks.Add(new ContractLink { ContractId = contract.Id, Name = "Shared folder", Url = "https://x.org/folder", AdminOnly = false });
        db.ContractLinks.Add(new ContractLink { ContractId = contract.Id, Name = "Other admin link", Url = "https://x.org/admin", AdminOnly = true });
        db.SaveChanges();
        return contract;
    }

    [Fact]
    public async Task One_call_clears_the_document_and_only_its_link()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = WithDocument(db);

        Assert.Equal(204, StatusOf(await Controller(db).RemoveSigningDocument(contract.Id, default)));

        var saved = await db.Contracts.Include(c => c.Links).SingleAsync();
        Assert.Null(saved.EnvelopeId);
        Assert.Equal(["Other admin link", "Shared folder"], saved.Links.Select(l => l.Name).Order());
    }


    [Fact]
    public async Task Removing_archives_the_document_in_the_signing_tool_first()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = WithDocument(db);
        var tool = new Archiver();

        Assert.Equal(204, StatusOf(await Controller(db, tool: tool).RemoveSigningDocument(contract.Id, default)));

        Assert.Equal("abc123", tool.Archived);
    }

    [Fact]
    public async Task If_the_signing_tool_refuses_the_contract_is_left_as_it_was()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = WithDocument(db);
        var tool = new Archiver { Failure = new DocumentSigningException("PandaDoc is down") };

        Assert.Equal(502, StatusOf(await Controller(db, tool: tool).RemoveSigningDocument(contract.Id, default)));

        var saved = await db.Contracts.Include(c => c.Links).SingleAsync();
        Assert.Equal("abc123", saved.EnvelopeId);
        Assert.Equal(3, saved.Links.Count);
    }
    [Fact]
    public async Task An_errored_contract_goes_back_to_draft_with_its_message_cleared()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = WithDocument(db, ContractStatus.Error);

        await Controller(db).RemoveSigningDocument(contract.Id, default);

        var saved = await db.Contracts.SingleAsync();
        Assert.Equal(ContractStatus.Draft, saved.Status);
        Assert.Null(saved.ErrorMessage);
    }

    [Fact]
    public async Task It_is_admin_only_and_rejects_missing_unsent_or_sent_contracts()
    {
        await using var db = TestDbContextFactory.Create();
        var withDoc = WithDocument(db);
        var sent = SigningSeed.ContractWithRequest(db, Seed.DisasterResponse(db, 5), Seed.Hotel(db, "H2"), contractId: 2, status: ContractStatus.Sent);
        sent.EnvelopeId = "zzz";
        var noDoc = SigningSeed.ContractWithRequest(db, Seed.DisasterResponse(db, 6), Seed.Hotel(db, "H3"), contractId: 3);
        db.SaveChanges();

        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(ContractSigningController), nameof(ContractSigningController.RemoveSigningDocument));
        Assert.Equal(404, StatusOf(await Controller(db).RemoveSigningDocument(999, default)));
        Assert.Equal(409, StatusOf(await Controller(db).RemoveSigningDocument(noDoc.Id, default)));
        Assert.Equal(409, StatusOf(await Controller(db).RemoveSigningDocument(sent.Id, default)));
        Assert.Equal("abc123", (await db.Contracts.SingleAsync(c => c.Id == withDoc.Id)).EnvelopeId); // untouched by the rejected calls
    }
}

public class TemplateNameTokenTests
{
    private static Contract Client() => new()
    {
        ContractId = 7,
        Version = 0,
        StartDate = new DateOnly(2026, 11, 1),
        EndDate = new DateOnly(2026, 11, 8),
        SingleRoomCount = 2,
        SingleRoomRate = 100m,
        DoubleRoomCount = 1,
        DoubleRoomRate = 150m,
        DailyTaxRate = 10m,
        DailyParkingFee = 5m,
        ArePetsAllowed = true,
        DailyPetFee = 20m,
        OneTimePetFee = 50m,
        PaymentMethod = PaymentMethod.DirectBill,
        Hotel = new Hotel { Name = "Inn", AddressLine1 = "1 Main St", AddressLine2 = "Ste 2", City = "Austin", StateCode = "TX", ZipCode = "78701" },
        DisasterResponse = new DisasterResponse { DrNumber = 5, FiscalYear = 2026, Name = "Floods" },
        LodgingRequests =
        [
            new LodgingRequest { Id = 1, RequestId = "5-26-0001", RequestDate = new DateOnly(2026, 11, 1) },
            new LodgingRequest { Id = 2, RequestId = "5-26-0002", RequestDate = new DateOnly(2026, 11, 3) },
        ],
    };

    [Fact]
    public void The_templates_own_names_get_their_values()
    {
        var t = ContractSigningTokens.Build(Client());

        Assert.Equal("2", t["SingleRoomCount"]);
        Assert.Equal("1", t["DoubleRoomCount"]);
        Assert.Equal("100.00", t["SingleRoomRate"]);
        Assert.Equal("1 Main St, Ste 2, Austin, TX 78701", t["HotelAddress"]);
        Assert.Equal("5-26", t["DRONbr"]);
        Assert.Equal("5-26-0002", t["RequestId"]);                 // the newest request on this contract version
        Assert.Equal("20.00", t["PetFees"]);
        Assert.Equal("50.00", t["OneTimePetFee"]);
        Assert.Equal("5.00", t["ParkingFees"]);
        Assert.Equal("Yes", t["DirectBilling"]);
        Assert.Equal("No", t["CreditCardBilling"]);
    }

    [Fact]
    public void A_room_type_the_contract_does_not_have_has_no_rate_so_a_client_contract_has_no_conference_rate()
    {
        var t = ContractSigningTokens.Build(Client());

        Assert.Equal("0", t["ConferenceRoomCount"]);
        Assert.Equal("0.00", t["ConferenceRoomRate"]);
        Assert.Equal("0.00", t["AdaRoomRate"]);
    }

    [Fact]
    public void The_total_matches_the_contract_form_grand_total()
    {
        // per night = 2*(100+10) + 1*(150+10) = 380; total = 380 * 7 nights
        Assert.Equal("2660.00", ContractSigningTokens.Build(Client())["TotalContractValue"]);

        var noPets = Client();
        noPets.ArePetsAllowed = false;
        var t = ContractSigningTokens.Build(noPets);
        Assert.Equal("0.00", t["PetFees"]);
        Assert.Equal("2660.00", t["TotalContractValue"]); // pets don't change the room-based total
    }

    [Fact]
    public void Credit_card_contracts_flip_the_billing_choice()
    {
        var c = Client();
        c.PaymentMethod = PaymentMethod.CreditCard;

        var t = ContractSigningTokens.Build(c);

        Assert.Equal("No", t["DirectBilling"]);
        Assert.Equal("Yes", t["CreditCardBilling"]);
    }

    [Theory]
    [InlineData(true, "will")]
    [InlineData(false, "will not")]
    public void Donated_rooms_and_incidentals_fill_their_template_variables(bool redCrossPays, string expected)
    {
        var c = Client();
        c.DonatedRoomsCount = 4;
        c.RedCrossResponsibleForIncidentals = redCrossPays;

        var t = ContractSigningTokens.Build(c);

        Assert.Equal("4", t["NbrNightDonated"]);
        Assert.Equal(expected, t["RedCrossAccountableForIncidentalValue"]);
        Assert.Equal(expected, t["RedCrossAccountableForIncidental"]);
    }

    [Fact]
    public void Every_dropdown_and_checkbox_is_also_sent_under_its_merge_field_name()
    {
        var t = ContractSigningTokens.Build(Client());

        foreach (var name in new[] { "SingleRoomTaxStatus", "DoubleRoomTaxStatus", "AdaRoomTaxStatus", "ConferenceRoomTaxStatus" })
            Assert.Equal(t[name], t[name + "Value"]);
    }

    [Fact]
    public void Template_variables_with_a_default_are_not_reported_but_other_gaps_still_are()
    {
        var template = new SigningTemplateDetails("t", "T", ["Hotel"], ["RedCrossLodgingRepresentativePhone", "HotelFaxNumber", "HotelAddress"], [],
            DefaultedTokens: ["RedCrossLodgingRepresentativePhone"]);
        var values = ContractSigningTokens.Build(Client());

        var warnings = SigningDocumentChecks.Warnings(template, values, [new SigningRecipient("a@b.c", null, null, "Hotel")], "Hotel");

        var message = Assert.Single(warnings);
        Assert.Contains("HotelFaxNumber", message);
        Assert.DoesNotContain("RedCross", message);
        Assert.DoesNotContain("HotelAddress", message);
    }

    [Fact]
    public void Rooms_are_spelled_out_for_the_cancelled_and_extension_sections()
    {
        Assert.Equal("3 Single Rooms, 2 Double Rooms and 1 Conference room", ContractSigningTokens.Spelled(3, 2, 0, 1));
        Assert.Equal("1 Single room", ContractSigningTokens.Spelled(1, 0, 0, 0));
        Assert.Equal("2 Double Rooms and 1 ADA room", ContractSigningTokens.Spelled(0, 2, 1, 0));
        Assert.Equal("No rooms", ContractSigningTokens.Spelled(0, 0, 0, 0));

        var previous = Client(); previous.SingleRoomCount = 5;   // 5 single, 1 double before
        Assert.Equal("3 Single Rooms", ContractSigningTokens.Build(Amended(LodgingRequestActionType.Cancellation, 2, 1), null, previous)["CancelRooms"]);
        Assert.Equal("2 Single Rooms and 1 Double room", ContractSigningTokens.Build(Amended(LodgingRequestActionType.Extension, 2, 1), null, previous)["ExtensionRooms"]);
    }

    private static Contract Amended(string action, int single, int dbl)
    {
        var amendment = Client();   // v0 shape: 2 single, 1 double
        amendment.Version = 1;
        amendment.SingleRoomCount = single;
        amendment.DoubleRoomCount = dbl;
        foreach (var l in amendment.LodgingRequests) l.ActionType = action;
        return amendment;
    }

    [Fact]
    public void A_cancellation_of_every_room_checks_All_Rooms_otherwise_Only_Rooms_with_the_text()
    {
        var before = Client();   // 2 single, 1 double

        var all = ContractSigningTokens.Build(Amended(LodgingRequestActionType.Cancellation, 0, 0), null, before);
        Assert.Equal("Yes", all["IsCancellAllRooms"]);
        Assert.Equal("No", all["IsPartialCancellation"]);
        Assert.Equal("N/A", all["CancelRooms"]);

        var some = ContractSigningTokens.Build(Amended(LodgingRequestActionType.Cancellation, 1, 1), null, before); // 1 single cancelled
        Assert.Equal("No", some["IsCancellAllRooms"]);
        Assert.Equal("Yes", some["IsPartialCancellation"]);
        Assert.Equal("1 Single room", some["CancelRooms"]);
        Assert.Equal("No", some["IsExtendAllRooms"]);       // a cancellation is not an extension
        Assert.Equal("No", some["IsPartialExtension"]);
    }

    [Fact]
    public void An_extension_of_every_room_checks_All_Rooms_otherwise_Only_Rooms_with_the_text()
    {
        var before = Client();   // 2 single, 1 double

        var all = ContractSigningTokens.Build(Amended(LodgingRequestActionType.Extension, 2, 1), null, before);
        Assert.Equal("Yes", all["IsExtendAllRooms"]);
        Assert.Equal("No", all["IsPartialExtension"]);
        Assert.Equal("N/A", all["ExtensionRooms"]);

        var some = ContractSigningTokens.Build(Amended(LodgingRequestActionType.Extension, 1, 0), null, before);
        Assert.Equal("No", some["IsExtendAllRooms"]);
        Assert.Equal("Yes", some["IsPartialExtension"]);
        Assert.Equal("1 Single room", some["ExtensionRooms"]);
        Assert.Equal("No", some["IsPartialCancellation"]);      // an extension is not a cancellation
    }

    // The real names, read from the live PandaDoc templates ("Contract for Emergency Disaster Lodging" and its Amendment).
    private static readonly string[] ContractTemplateTokens =
    [
        "CancellationPolicy", "ConferenceRoomCount", "ConferenceRoomRate", "ConferenceRoomTaxAmount", "ContractEndDate", "ContractStartDate",
        "CreditCardBilling", "DRONbr", "DirectBilling", "DoubleRoomCount", "DoubleRoomRate", "DoubleRoomTaxAmount", "HotelAddress", "HotelName",
        "NbrContractWeeks", "NbrNightDonated", "OneTimePetFee", "ParkingFees", "PetFees", "RedCrossAfterHoursEmergencyPhone",
        "RedCrossLodgingRepresentativeEmail", "RedCrossLodgingRepresentativePhone", "RequestId", "SingleRoomCount", "SingleRoomRate",
        "SingleRoomTaxAmount", "SingleTaxExempt", "TotalContractValue",
    ];
    private static readonly string[] ContractTemplateDefaults = ["NbrNightDonated", "RedCrossAfterHoursEmergencyPhone", "RedCrossLodgingRepresentativeEmail", "RedCrossLodgingRepresentativePhone"];
    private static readonly string[] ContractTemplateFields =
        ["DirectBilling", "CreditCardBilling"];   // the only fields with a merge field name
    private static readonly string[] ContractTemplateUnlinked =
        ["SingleRoomTaxStatus", "DoubleRoomTaxStatus", "ConferenceRoomTaxStatus", "RedCrossAccountableForIncidentalCharges", "Checkbox2"];
    private static readonly string[] AmendmentTemplateTokens =
        ["AmmendedContractNbr", "CancelRooms", "CancelRoomsDate", "ContractEffectiveDate", "ContractEndDate", "ContractNbr", "ExtensionRooms", "HotelAddress", "HotelName", "IsCancellation"];
    private static readonly string[] AmendmentTemplateFields =
        ["IsCancellation"];
    private static readonly string[] AmendmentTemplateUnlinked =
        ["IsExtension", "IsExtendAllRooms", "IsPartialExtension", "IsCancellAllRooms", "IsPartialCancellation", "checkbox_1"];

    private static readonly SigningRecipient[] Hotel = [new("pat@hotel.com", "Pat", "Lee", "Hotel Signer")];

    [Fact]
    public void Every_variable_and_field_of_the_real_contract_template_is_filled_except_the_ones_nobody_can_fill()
    {
        var values = ContractSigningTokens.Build(Client());
        var template = new SigningTemplateDetails("t", "T", ["Hotel Signer"], ContractTemplateTokens, ContractTemplateFields, ContractTemplateDefaults, null, ContractTemplateUnlinked);

        var warnings = SigningDocumentChecks.Warnings(template, values, Hotel, "Hotel Signer");

        Assert.DoesNotContain(warnings, w => w.Contains("template variables")); // every variable has a value
        Assert.DoesNotContain(warnings, w => w.Contains("were left blank"));      // the linked checkboxes are filled        var unlinked = Assert.Single(warnings, w => w.Contains("no merge field name"));        Assert.Contains("SingleRoomTaxStatus", unlinked);                         // the app has a value, but PandaDoc can't take it until a merge field is set        Assert.Contains("DoubleRoomTaxStatus", unlinked);        Assert.DoesNotContain("Checkbox2", unlinked);                              // nothing to put in the reviewer's own checkbox        Assert.DoesNotContain("RedCrossAccountableForIncidentalCharges", unlinked);
    }

    [Fact]
    public void Every_variable_and_field_of_the_real_amendment_template_is_filled()
    {
        var previous = Client(); previous.SingleRoomCount = 5;
        var values = ContractSigningTokens.Build(Amended(LodgingRequestActionType.Cancellation, 2, 1), null, previous);
        var template = new SigningTemplateDetails("t", "T", ["Hotel Signer"], AmendmentTemplateTokens, AmendmentTemplateFields, null, null, AmendmentTemplateUnlinked);

        var warnings = SigningDocumentChecks.Warnings(template, values, Hotel, "Hotel Signer");

        var tokens = warnings.SingleOrDefault(w => w.Contains("template variables")) ?? "";
        Assert.DoesNotContain("CancelRoomsDate", tokens);                       // sent as N/A until there is a rule for this date
        Assert.DoesNotContain("AmmendedContractNbr", tokens);
        Assert.DoesNotContain("ContractNbr", tokens.Replace("AmmendedContractNbr", ""));
        var unlinked = Assert.Single(warnings, w => w.Contains("no merge field name")); Assert.Contains("IsCancellAllRooms", unlinked);                           // PandaDoc can't take these until each has a merge field        Assert.Contains("IsExtension", unlinked);        Assert.DoesNotContain("IsCancellation", unlinked);                         // this one is linked, so it is filled        Assert.DoesNotContain("checkbox_1", unlinked);
        Assert.Equal("Yes", values["IsCancellation"]);
    }

    [Fact]
    public void Dropdown_and_checkbox_values_are_also_sent_under_the_Value_merge_field_names()
    {
        var t = ContractSigningTokens.Build(Client());
        Assert.Equal("tax exempt", t["ConferenceRoomTaxStatusValue"]); // the merge field verified against the live template; this contract has no conference rooms
        Assert.Equal("plus tax", t["SingleRoomTaxStatusValue"]);

        var previous = Client(); previous.SingleRoomCount = 5;
        var a = ContractSigningTokens.Build(Amended(LodgingRequestActionType.Cancellation, 2, 1), null, previous);
        Assert.Equal("Yes", a["IsPartialCancellationValue"]);
        Assert.Equal("No", a["IsExtensionValue"]);
    }

    [Fact]
    public void More_rooms_than_before_cancels_none_and_an_initial_contract_has_no_amendment_values()
    {
        var previous = Client();
        previous.SingleRoomCount = 1;
        var amendment = Amended(LodgingRequestActionType.Cancellation, 2, 1);   // 2 single now, more than before

        var t = ContractSigningTokens.Build(amendment, null, previous);
        Assert.Equal("No", t["IsPartialCancellation"]);
        Assert.Equal("N/A", t["CancelRooms"]);
        Assert.Equal("N/A", t["CancelRoomsDate"]);
        Assert.Equal("N/A", t["ExtensionRooms"]);
        Assert.Equal("N/A", t["ExtensionRoomsDate"]);
        Assert.DoesNotContain("IsCancellation", ContractSigningTokens.Build(Client()).Keys);
    }

    [Fact]
    public void An_amendment_uses_its_request_id_as_the_amended_number_and_the_contract_number_is_the_initial_request()
    {
        var amendment = Client();
        amendment.Version = 2;

        var t = ContractSigningTokens.Build(amendment);

        Assert.Equal("5-26-0002", t["AmmendedContractNbr"]); // the amendment's newest request
        Assert.Equal("5-26-0001", t["ContractNbr"]);          // the earliest request on the contract, not the contract id and version
        Assert.Equal("1-26-0001", ContractSigningTokens.Build(amendment, null, null, "1-26-0001")["ContractNbr"]); // the controller passes the original request from the first version
    }

    [Fact]
    public void Documents_are_named_by_the_request_id_with_Amendment_for_an_amendment()
    {
        Assert.Equal("Contract for Emergency Disaster Lodging 5-26-0002", ContractSigningTokens.DocumentName(Client()));

        var amendment = Client();
        amendment.Version = 1;
        Assert.Equal("Contract for Emergency Disaster Lodging Amendment 5-26-0002", ContractSigningTokens.DocumentName(amendment));
    }
}

public class TaxAndWeeksTokenTests
{
    private static Contract Make(decimal tax, int nights = 7) => new()
    {
        ContractId = 1,
        StartDate = new DateOnly(2026, 11, 1),
        EndDate = new DateOnly(2026, 11, 1).AddDays(nights),
        SingleRoomCount = 2,
        SingleRoomRate = 100m,
        DoubleRoomCount = 0,
        DailyTaxRate = tax,
        Hotel = new Hotel { Name = "Inn" },
        DisasterResponse = new DisasterResponse { DrNumber = 5, FiscalYear = 2026, Name = "F" },
    };

    [Fact]
    public void No_tax_entered_means_tax_exempt_with_zero_tax()
    {
        var t = ContractSigningTokens.Build(Make(tax: 0));

        Assert.Equal("tax exempt", t["SingleTaxExempt"]);
        Assert.Equal("tax exempt", t["SingleRoomTaxStatus"]);
        Assert.Equal("0.00", t["SingleRoomTaxAmount"]);
        Assert.Equal("0.00", t["DoubleRoomTaxAmount"]);
    }

    [Fact]
    public void Rich_text_contract_notes_reach_the_signing_document_as_plain_text()
    {
        var contract = Make(tax: 0);
        contract.Notes = "<p>Late <b>check-in</b> &amp; early checkout</p><ul><li>Pets: no</li><li>Parking: free</li></ul>";

        Assert.Equal("Late check-in & early checkout\nPets: no\nParking: free", ContractSigningTokens.Build(contract)["Contract.Notes"]);

        contract.Notes = "Plain & simple"; // legacy plain-text notes are left exactly as typed
        Assert.Equal("Plain & simple", ContractSigningTokens.Build(contract)["Contract.Notes"]);
        contract.Notes = null;
        Assert.Equal("", ContractSigningTokens.Build(contract)["Contract.Notes"]);
    }

    [Fact]
    public void Additional_notes_typed_at_generation_fill_the_AdditionalNotes_value()
    {
        Assert.Equal("Late check-in", ContractSigningTokens.Build(Make(tax: 0), "  Late check-in ")["AdditionalNotes"]);
        Assert.Equal("", ContractSigningTokens.Build(Make(tax: 0))["AdditionalNotes"]);
    }

    [Fact]
    public void A_tax_makes_the_contract_not_exempt_and_applies_the_daily_tax_amount_to_each_room_type_in_use()
    {
        var t = ContractSigningTokens.Build(Make(tax: 12.5m));

        Assert.Equal("plus tax", t["SingleTaxExempt"]);
        Assert.Equal("plus tax", t["SingleRoomTaxStatus"]);
        Assert.Equal("12.50", t["SingleRoomTaxAmount"]);
        // The contract has only single rooms, so the other types carry no tax.
        foreach (var type in new[] { "Double", "Ada", "Conference" })
        {
            Assert.Equal("0.00", t[$"{type}RoomTaxAmount"]);
            Assert.Equal("tax exempt", t[$"{type}RoomTaxStatus"]);
        }
    }

    [Theory]
    [InlineData(1)]
    [InlineData(7)]
    [InlineData(10)]
    [InlineData(30)]
    public void The_contract_weeks_value_is_the_number_of_nights(int nights)
    {
        Assert.Equal(nights.ToString(), ContractSigningTokens.Build(Make(0, nights))["NbrContractWeeks"]);
    }

    [Fact]
    public void Nights_donated_is_completed_by_hand_so_it_is_never_reported()
    {
        var template = new SigningTemplateDetails("t", "T", [], ["NbrNightDonated", "nbrnightdonated", "Missing"], []);

        var warning = Assert.Single(SigningDocumentChecks.Warnings(template, ContractSigningTokens.Build(Make(0)), [new SigningRecipient("a@b.c", null, null, "Hotel")], "Hotel"));

        Assert.Contains("Missing", warning);
        Assert.DoesNotContain("NbrNightDonated", warning);
    }
}

/// <summary>A contract as signing needs it: with a hotel and a lodging request assigned.</summary>
internal static class SigningSeed
{
    /// <summary>A tool's template for new contracts and its one for any amendment; an empty id adds none.</summary>
    public static void Templates(ApplicationDbContext db, string provider, string newTemplateId, string amendmentTemplateId = "", string fieldMapping = "")
    {
        if (newTemplateId.Length > 0) Template(db, provider, newTemplateId, ContractTemplateUse.New, fieldMapping);
        if (amendmentTemplateId.Length > 0) Template(db, provider, amendmentTemplateId, ContractTemplateUse.Amendment, fieldMapping);
    }

    public static ContractTemplate Template(ApplicationDbContext db, string provider, string templateId, string usedFor, string fieldMapping = "")
    {
        var template = new ContractTemplate { Provider = provider, TemplateId = templateId, TemplateName = templateId, UsedFor = usedFor, FieldMapping = fieldMapping };
        db.ContractTemplates.Add(template);
        db.SaveChanges();
        return template;
    }

    public static Contract ContractWithRequest(ApplicationDbContext db, DisasterResponse dr, Hotel hotel, int contractId = 1, int version = 0,
        int singleRooms = 3, int doubleRooms = 0, ContractStatus status = ContractStatus.Draft, DateOnly? start = null, DateOnly? end = null, bool withRequest = true,
        string action = LodgingRequestActionType.New)
    {
        var contract = Seed.Contract(db, dr, hotel, contractId, version, singleRooms, doubleRooms, status, start, end);
        if (withRequest) Seed.LodgingRequest(db, dr, $"R-{contract.Id}", contract: contract, actionType: action);
        return contract;
    }
}

public class SigningRequiresHotelAndRequestTests
{
    private sealed class NullStorage : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult("x");
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class Fake : IDocumentSigningProvider, IDocumentSigningSettings
    {
        public string Name => "fake";
        public string? Archived { get; private set; }
        public Task ArchiveDocumentAsync(string documentId, CancellationToken ct = default) { if (ArchiveFailure is not null) throw ArchiveFailure; Archived = documentId; return Task.CompletedTask; }
        public Exception? ArchiveFailure { get; set; }
        public Task<DocumentSigningSettings> GetAsync(CancellationToken ct = default) => Task.FromResult(new DocumentSigningSettings("k", "Hotel"));
        public Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct = default) => throw new NotSupportedException();
        public Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct = default) => throw new DocumentSigningException("n/a");
        public Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search = null, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct = default) =>
            Task.FromResult(new SigningDocument("doc-1", request.Name, "draft", "https://x/doc-1"));
    }

    [Fact]
    public async Task A_contract_with_no_lodging_request_cannot_have_a_document_generated()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SigningSeed.ContractWithRequest(db, Seed.DisasterResponse(db), Seed.Hotel(db), withRequest: false);
        var f = new Fake();
        SigningSeed.Templates(db, f.Name, "t", "a");
        var controller = new ContractSigningController(db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, SigningTools.Of(f), f);

        var result = await controller.CreateSigningDocument(contract.Id, null, default);

        Assert.Equal(409, Results.StatusOf(result.Result!));
        Assert.Null((await db.Contracts.FindAsync(contract.Id))!.EnvelopeId);
    }

    [Fact]
    public async Task A_contract_with_a_hotel_and_a_lodging_request_can()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = SigningSeed.ContractWithRequest(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var f = new Fake();
        SigningSeed.Templates(db, f.Name, "t", "a");
        var controller = new ContractSigningController(db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, SigningTools.Of(f), f);

        var result = await controller.CreateSigningDocument(contract.Id, null, default);

        Assert.Equal("doc-1", result.Value!.Id);
    }
}
