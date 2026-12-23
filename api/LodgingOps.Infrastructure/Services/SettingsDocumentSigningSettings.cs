using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Secrets;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Reads the document signing settings on every call. The templates and the hotel recipient role are on the Settings page (the
/// database); the API key comes from configuration (Key Vault in Azure).
/// </summary>
public sealed class SettingsDocumentSigningSettings : IDocumentSigningSettings
{
    public const string DefaultRecipientRole = "Hotel";

    private static readonly string[] SettingsKeys = [AppSettingKeys.DocumentSigningContractTemplateId, AppSettingKeys.DocumentSigningAmendmentTemplateId, AppSettingKeys.DocumentSigningRecipientRole];

    private readonly IApplicationDbContext _db;
    private readonly IConfiguration _configuration;

    public SettingsDocumentSigningSettings(IApplicationDbContext db, IConfiguration configuration)
    {
        _db = db;
        _configuration = configuration;
    }

    public async Task<DocumentSigningSettings> GetAsync(CancellationToken ct)
    {
        var rows = await _db.AppSettings.AsNoTracking()
            .Where(s => SettingsKeys.Contains(s.Key))
            .ToDictionaryAsync(s => s.Key, s => s.Value.Trim(), ct);
        string Setting(string key) => rows.GetValueOrDefault(key) ?? string.Empty;

        var role = Setting(AppSettingKeys.DocumentSigningRecipientRole);
        return new DocumentSigningSettings(
            AppSecrets.Usable(_configuration[AppSecrets.DocumentSigningApiKey]),
            Setting(AppSettingKeys.DocumentSigningContractTemplateId),
            Setting(AppSettingKeys.DocumentSigningAmendmentTemplateId),
            role.Length == 0 ? DefaultRecipientRole : role);
    }
}
