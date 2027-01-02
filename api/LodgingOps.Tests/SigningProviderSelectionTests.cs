using System.Security.Cryptography;
using System.Text.Json;
using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Domain.Secrets;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using LodgingOps.Signing.DocuSign;
using LodgingOps.Signing.PandaDoc;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

/// <summary>Two signing tools side by side: which one is used, with which settings, and what happens to documents after a switch.</summary>
public class SigningProviderSelectionTests
{
    private sealed class Tool(string name, TimeSpan? interval = null) : IDocumentSigningProvider
    {
        public string Name => name;
        public TimeSpan StatusCheckInterval => interval ?? TimeSpan.FromMinutes(1);
        public List<string> Calls { get; } = [];
        public CreateSigningDocumentRequest? Created { get; private set; }
        public SigningTemplateDetails Template { get; set; } = new("t", "T", ["Hotel"], [], []);
        public Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<SigningTemplate>>([new(name + "-1", name)]);
        public Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct) => Task.FromResult(Template);
        public Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct) => Task.FromResult<IReadOnlyList<SigningDocument>>([]);
        public Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct) { Calls.Add("get " + documentId); return Task.FromResult(new SigningDocument(documentId, "D", "sent", "https://x")); }
        public Task ArchiveDocumentAsync(string documentId, CancellationToken ct) { Calls.Add("archive " + documentId); return Task.CompletedTask; }
        public Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct)
        {
            Created = request;
            return Task.FromResult(new SigningDocument(name + "-doc", request.Name, "draft", "https://x/" + name + "-doc"));
        }
    }

    private readonly ApplicationDbContext _db = TestDbContextFactory.Create();
    private readonly Tool _panda = new(SigningProviders.PandaDoc);
    private readonly Tool _docu = new(SigningProviders.DocuSign, TimeSpan.FromMinutes(16));

    private void Set(string key, string value)
    {
        if (_db.AppSettings.SingleOrDefault(s => s.Key == key) is { } row) row.Value = value;
        else _db.AppSettings.Add(new AppSetting { Key = key, Value = value });
        _db.SaveChanges();
    }

    private SettingsDocumentSigningProviders Providers => new(_db, [_panda, _docu]);
    private SettingsDocumentSigningSettings Settings => new(_db, TestConfiguration.Of((AppSecrets.DocumentSigningApiKey, "panda-key")));
    private SigningController Signing => new(Providers, _db, NullLogger<SigningController>.Instance);
    private ContractSigningController Contracts => new(_db, new TestCurrentUser(AppRole.Admin), NullLogger<ContractSigningController>.Instance, Providers, Settings);

    [Theory]
    [InlineData(null, "PandaDoc")]
    [InlineData("", "PandaDoc")]
    [InlineData("docusign", "DocuSign")]
    public async Task The_setting_decides_the_active_tool_and_blank_means_PandaDoc(string? setting, string expected)
    {
        if (setting is not null) Set(AppSettingKeys.DocumentSigningProvider, setting);

        Assert.Equal(expected, (await Providers.GetActiveAsync(default)).Name);
    }

    [Fact]
    public async Task An_unknown_provider_in_the_setting_is_an_error_not_a_silent_default()
    {
        Set(AppSettingKeys.DocumentSigningProvider, "Other");

        await Assert.ThrowsAsync<DocumentSigningException>(() => Providers.GetActiveAsync(default));
        Assert.Null(Providers.Find("Other"));
    }

    [Fact]
    public async Task Each_tool_has_its_own_role_and_credentials()
    {
        Set(AppSettingKeys.DocuSignRecipientRole, "Vendor");
        Set(AppSettingKeys.DocumentSigningProvider, "DocuSign");

        Assert.Equal(new DocumentSigningSettings("", "Vendor"), await Settings.GetAsync(default));
        Assert.Equal(new DocumentSigningSettings("panda-key", "Hotel"), await Settings.GetForAsync("PandaDoc", default));
    }

    [Fact]
    public async Task A_document_stays_with_the_tool_that_made_it_after_the_setting_changes()
    {
        var contract = SigningSeed.ContractWithRequest(_db, Seed.DisasterResponse(_db), Seed.Hotel(_db));
        SigningSeed.Templates(_db, "DocuSign", "docu-tpl");
        Set(AppSettingKeys.DocumentSigningProvider, "DocuSign");
        ValueOf(await Contracts.CreateSigningDocument(contract.Id, null, default));
        Assert.Equal("DocuSign", contract.SigningProvider);
        Assert.Equal("docu-tpl", _docu.Created!.TemplateId);

        Set(AppSettingKeys.DocumentSigningProvider, "PandaDoc");
        contract.SigningStatusCheckedAtUtc = null;
        await _db.SaveChangesAsync();
        await Contracts.RefreshSigningStatus(default);
        Assert.Equal(204, StatusOf(await Contracts.RemoveSigningDocument(contract.Id, default)));

        Assert.Equal(["get DocuSign-doc", "archive DocuSign-doc"], _docu.Calls);
        Assert.Empty(_panda.Calls);
        Assert.Null(contract.SigningProvider);
    }

    [Fact]
    public async Task Each_document_is_checked_no_more_often_than_its_tool_allows()
    {
        var hotel = Seed.Hotel(_db);
        var panda = Seed.Contract(_db, Seed.DisasterResponse(_db, drNumber: 1), hotel, 1);
        var docu = Seed.Contract(_db, Seed.DisasterResponse(_db, drNumber: 2), hotel, 2);
        (panda.EnvelopeId, docu.EnvelopeId, docu.SigningProvider) = ("p", "d", "DocuSign"); // no provider recorded means PandaDoc
        panda.SigningStatusCheckedAtUtc = docu.SigningStatusCheckedAtUtc = DateTime.UtcNow.AddMinutes(-10);
        await _db.SaveChangesAsync();

        var result = ValueOf(await Contracts.RefreshSigningStatus(default));

        Assert.Equal(new RefreshSigningStatusResultDto(1, 1, 0), result);
        Assert.Equal(["get p"], _panda.Calls);
        Assert.Empty(_docu.Calls);
    }

    [Fact]
    public async Task A_mapped_field_is_filled_when_a_document_is_created()
    {
        var contract = SigningSeed.ContractWithRequest(_db, Seed.DisasterResponse(_db), Seed.Hotel(_db));
        _panda.Template = new("t", "T", ["Hotel"], [], ["Lodging Property"]);
        SigningSeed.Templates(_db, "PandaDoc", "tpl", fieldMapping: "Lodging Property = Hotel.Name");

        ValueOf(await Contracts.CreateSigningDocument(contract.Id, null, default));

        Assert.Equal("Test Hotel", _panda.Created!.Fields!["Lodging Property"]);
    }

    [Fact]
    public async Task Templates_come_from_the_active_tool_or_the_one_asked_for()
    {
        Assert.Equal("PandaDoc", Assert.Single(ValueOf(await Signing.GetTemplates(null, default))).Name);
        Assert.Equal("DocuSign", Assert.Single(ValueOf(await Signing.GetTemplates("docusign", default))).Name);
        Assert.Equal(400, StatusOf(await Signing.GetTemplates("other", default)));
        Assert.Equal(400, StatusOf(await Signing.GetTemplate("t", "other", default)));
        Assert.Equal(400, StatusOf(await Signing.GetTemplateFields("t", "other", default)));
    }

    [Fact]
    public async Task Template_fields_show_which_app_value_fills_each_one_by_name()
    {
        _panda.Template = new("t", "T", ["Hotel"], [], [], FieldDetails:
        [
            new("Contract.StartDate", "token"), new("Lodging Property", "text", "Hotel"), new("Mystery", "text"),
            new("Hotel.Name", "signature", "Hotel", Fillable: false), new("Pets", "dropdown", Options: ["Yes", "No"]),
        ]);

        var fields = ValueOf(await Signing.GetTemplateFields("t", null, default)).ToDictionary(f => f.Name);

        Assert.Equal("Contract.StartDate", fields["Contract.StartDate"].AppValue);
        Assert.Null(fields["Lodging Property"].AppValue);
        Assert.Null(fields["Mystery"].AppValue);
        Assert.Null(fields["Hotel.Name"].AppValue); // only the signer completes it
        Assert.Equal(["Yes", "No"], fields["Pets"].Options!);
    }

    [Fact]
    public async Task Providers_report_what_each_still_needs()
    {
        SigningSeed.Templates(_db, "PandaDoc", "a", "b");

        var providers = ValueOf(await Signing.GetProviders(default));

        Assert.Equal([("PandaDoc", true, true), ("DocuSign", false, false)], providers.Select(p => (p.Name, p.Active, p.Ready)));
        Assert.Equal(["DocuSign template for a new contract", "DocuSign template for amendments"], providers[1].Missing);
    }

    [Theory]
    [InlineData(nameof(SigningController.GetProviders))]
    [InlineData(nameof(SigningController.GetValues))]
    [InlineData(nameof(SigningController.GetTemplates))]
    [InlineData(nameof(SigningController.GetTemplate))]
    [InlineData(nameof(SigningController.GetTemplateFields))]
    public async Task The_signing_reads_are_admin_only(string action)
    {
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(SigningController), action);
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(SigningController), action);
    }

    [Fact]
    public async Task Saving_checks_the_provider_the_environment_and_the_private_key()
    {
        await AppSettingsSeeder.EnsureKnownAsync(_db);
        var controller = new SettingsController(_db, new TestCurrentUser(AppRole.Admin), new ReversingProtector());
        async Task<ActionResult<AppSettingDto>> Save(string key, string value) => await controller.Update(_db.AppSettings.Single(s => s.Key == key).Id, new(value), default);
        Assert.Equal("PandaDoc", _db.AppSettings.Single(s => s.Key == AppSettingKeys.DocumentSigningProvider).Value); // the starting value

        Assert.Equal("DocuSign", ValueOf(await Save(AppSettingKeys.DocumentSigningProvider, " docusign ")).Value);
        Assert.Equal(400, StatusOf(await Save(AppSettingKeys.DocumentSigningProvider, "Other")));
        Assert.Equal("Production", ValueOf(await Save(AppSettingKeys.DocuSignEnvironment, "production")).Value);
        Assert.Equal(400, StatusOf(await Save(AppSettingKeys.DocuSignEnvironment, "Staging")));
        var bad = await Save(AppSettingKeys.DocuSignPrivateKey, "super-secret");
        Assert.Equal(400, StatusOf(bad));
        Assert.DoesNotContain("super-secret", MessageOf(bad));
    }

    [Theory]
    [InlineData(AppSettingKeys.PandaDocApiKey)]
    [InlineData(AppSettingKeys.DocuSignPrivateKey)]
    public async Task A_saved_credential_is_encrypted_and_never_returned(string key)
    {
        await AppSettingsSeeder.EnsureKnownAsync(_db);
        using var rsa = RSA.Create(2048);
        var secret = rsa.ExportRSAPrivateKeyPem();
        var controller = new SettingsController(_db, new TestCurrentUser(AppRole.Admin), new ReversingProtector());

        var saved = ValueOf(await controller.Update(_db.AppSettings.Single(s => s.Key == key).Id, new(secret), default));

        Assert.DoesNotContain("PRIVATE", saved.Value);
        var stored = _db.AppSettings.Single(s => s.Key == key).Value;
        Assert.StartsWith(SecretValue.Prefix, stored);
        Assert.DoesNotContain("PRIVATE", stored);
        Assert.DoesNotContain("PRIVATE", JsonSerializer.Serialize(ValueOf(await controller.GetAll(default))));
    }

    [Fact]
    public async Task Saved_credentials_are_decrypted_and_a_blank_one_falls_back_to_configuration()
    {
        var protector = new ReversingProtector();
        Set(AppSettingKeys.DocuSignPrivateKey, protector.Protect("saved"));
        Set(AppSettingKeys.DocuSignIntegrationKey, "");
        var config = TestConfiguration.Of((AppSecrets.DocuSignPrivateKey, "vault"), (AppSecrets.DocuSignIntegrationKey, "ik"), (AppSecrets.DocuSignUserId, AppSecrets.Placeholder));

        var values = await new SigningCredentials(_db, config, protector).ReadAsync(default, AppSecrets.DocuSignPrivateKey, AppSecrets.DocuSignIntegrationKey, AppSecrets.DocuSignUserId);

        Assert.Equal(("saved", "ik", ""), (values[AppSecrets.DocuSignPrivateKey], values[AppSecrets.DocuSignIntegrationKey], values[AppSecrets.DocuSignUserId]));
    }

    [Fact]
    public async Task Both_libraries_are_registered_and_a_changed_credential_needs_no_restart()
    {
        var config = TestConfiguration.Of((AppSecrets.DocuSignIntegrationKey, "ik"), (AppSecrets.DocuSignPrivateKey, AppSecrets.Placeholder));
        var services = new ServiceCollection().AddSingleton<Microsoft.Extensions.Configuration.IConfiguration>(config).AddSingleton<IApplicationDbContext>(_db);
        LodgingOps.Api.ServiceCollectionExtensions.AddLodgingOpsDocumentSigning(services);
        using var scope = services.BuildServiceProvider(validateScopes: true).CreateScope();

        var providers = scope.ServiceProvider.GetRequiredService<IDocumentSigningProviders>();

        Assert.IsType<PandaDocSigningProvider>(providers.Find("PandaDoc"));
        var docuSign = Assert.IsType<DocuSignSigningProvider>(providers.Find("DocuSign"));
        Assert.Equal(["DocuSign user ID", "DocuSign private key"], await docuSign.MissingCredentialsAsync(default)); // the placeholder counts as not set
        Set(AppSettingKeys.DocuSignUserId, "user");
        Assert.Equal(["DocuSign private key"], await docuSign.MissingCredentialsAsync(default));
    }
}

/// <summary>Stands in for encryption: reverses the text, so a test can tell stored from readable.</summary>
internal sealed class ReversingProtector : ISecretProtector
{
    public string Protect(string plaintext) => plaintext.Length == 0 || SecretValue.IsProtected(plaintext) ? plaintext : SecretValue.Prefix + Reverse(plaintext);
    public string Unprotect(string stored) => SecretValue.IsProtected(stored) ? Reverse(stored[SecretValue.Prefix.Length..]) : stored;
    private static string Reverse(string text) => new(text.Reverse().ToArray());
}

public class SigningFieldMappingTests
{
    [Fact]
    public void Lines_are_read_and_blank_or_comment_lines_are_skipped()
    {
        var map = SigningFieldMapping.Parse("# hotel\r\nLodging = Hotel.Name\r\n\r\nA=B = Contract.Id\nbroken");

        Assert.Equal(new Dictionary<string, string> { ["Lodging"] = "Hotel.Name", ["A=B"] = "Contract.Id" }, map);
        Assert.Empty(SigningFieldMapping.Parse(" \n"));
    }

    [Fact]
    public void Saved_pairs_read_back_the_same_whatever_the_field_is_called()
    {
        (string, string)[] pairs = [("# of rooms", "Contract.Id"), ("\\odd", "Hotel.Name"), ("A = B", "Hotel.Phone")];

        Assert.Equal(pairs, SigningFieldMapping.Parse(SigningFieldMapping.Format(pairs)).Select(p => (p.Key, p.Value)));
    }

    [Theory]
    [InlineData("Lodging", "Hotel.Name", null)]
    [InlineData(" - ", "Hotel.Name", "is not a template field name")]
    [InlineData("a\nb", "Hotel.Name", "is not a template field name")]
    [InlineData("Lodging", "Hotel.Nope", "is not one of the app's fields")]
    [InlineData("lodging property", "Contract.Id", "mapped to two different fields")]
    public void Problems_are_explained(string field, string value, string? expected)
    {
        var problem = SigningFieldMapping.Validate([("Lodging Property", "Hotel.Name"), (field, value)]);

        if (expected is null) Assert.Null(problem); else Assert.Contains(expected, problem);
    }

    [Fact]
    public void A_mapping_wins_over_an_automatic_match_and_an_absent_value_changes_nothing()
    {
        var values = new Dictionary<string, string> { ["Hotel.Name"] = "Inn", ["Hotel.ContactName"] = "Pat" };

        var mapped = SigningFieldMapping.Apply(values, new Dictionary<string, string> { ["hotel name"] = "Hotel.ContactName", ["X"] = "Missing" });

        Assert.Equal("Pat", SigningValueMatcher.Match(["hotel name"], mapped)["hotel name"]);
        Assert.False(mapped.ContainsKey("X"));
        Assert.Equal("Inn", values["Hotel.Name"]);
    }

    [Fact]
    public void A_choice_the_template_does_not_offer_is_reported()
    {
        var template = new SigningTemplateDetails("t", "T", [], [], ["Tax"], FieldDetails: [new("Tax", "dropdown", Options: ["None"])]);

        var warnings = SigningDocumentChecks.Warnings(template, new Dictionary<string, string> { ["Tax"] = "plus tax" }, [new("a@b.c", null, null, "Hotel")], "Hotel", "DocuSign");

        Assert.Contains("'plus tax' is not one of: None", Assert.Single(warnings));
    }
}
