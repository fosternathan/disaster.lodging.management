using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Secrets;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Reads the document signing settings on every call. Each tool's templates, hotel recipient role and field mapping are on the
/// Settings page (the database); the PandaDoc API key comes from configuration (Key Vault in Azure).
/// </summary>
public sealed class SettingsDocumentSigningSettings : IDocumentSigningSettings
{
    public const string DefaultRecipientRole = "Hotel";

    private sealed record Keys(string ContractTemplate, string AmendmentTemplate, string RecipientRole, string FieldMapping);

    private static readonly IReadOnlyDictionary<string, Keys> ByProvider = new Dictionary<string, Keys>
    {
        [SigningProviders.PandaDoc] = new(AppSettingKeys.DocumentSigningContractTemplateId, AppSettingKeys.DocumentSigningAmendmentTemplateId,
            AppSettingKeys.DocumentSigningRecipientRole, AppSettingKeys.PandaDocFieldMapping),
        [SigningProviders.DocuSign] = new(AppSettingKeys.DocuSignContractTemplateId, AppSettingKeys.DocuSignAmendmentTemplateId,
            AppSettingKeys.DocuSignRecipientRole, AppSettingKeys.DocuSignFieldMapping),
    };

    private readonly IApplicationDbContext _db;
    private readonly IConfiguration _configuration;

    public SettingsDocumentSigningSettings(IApplicationDbContext db, IConfiguration configuration)
    {
        _db = db;
        _configuration = configuration;
    }

    /// <summary>The Signing Provider setting as saved; empty when it is not set.</summary>
    internal static async Task<string> ProviderSettingAsync(IApplicationDbContext db, CancellationToken ct) =>
        (await db.AppSettings.AsNoTracking().Where(s => s.Key == AppSettingKeys.DocumentSigningProvider).Select(s => s.Value).FirstOrDefaultAsync(ct))?.Trim() ?? string.Empty;

    public async Task<DocumentSigningSettings> GetAsync(CancellationToken ct) => await GetForAsync(await ProviderSettingAsync(_db, ct), ct);

    public async Task<DocumentSigningSettings> GetForAsync(string provider, CancellationToken ct)
    {
        var name = SigningProviders.Find(provider) ?? throw new DocumentSigningException($"'{provider}' is not a signing provider.");
        var keys = ByProvider[name];
        string[] wanted = [keys.ContractTemplate, keys.AmendmentTemplate, keys.RecipientRole, keys.FieldMapping];
        var rows = await _db.AppSettings.AsNoTracking()
            .Where(s => wanted.Contains(s.Key))
            .ToDictionaryAsync(s => s.Key, s => s.Value.Trim(), ct);
        string Setting(string key) => rows.GetValueOrDefault(key) ?? string.Empty;

        var role = Setting(keys.RecipientRole);
        return new DocumentSigningSettings(
            name == SigningProviders.PandaDoc ? AppSecrets.Usable(_configuration[AppSecrets.DocumentSigningApiKey]) : string.Empty,
            Setting(keys.ContractTemplate),
            Setting(keys.AmendmentTemplate),
            role.Length == 0 ? DefaultRecipientRole : role,
            SigningFieldMapping.Parse(Setting(keys.FieldMapping)));
    }
}
