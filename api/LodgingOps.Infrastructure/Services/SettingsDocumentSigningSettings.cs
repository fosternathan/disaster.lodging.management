using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Secrets;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Reads the document signing settings on every call: each tool's hotel recipient role is on the Settings page (the database); the
/// PandaDoc API key comes from configuration (Key Vault in Azure).
/// </summary>
public sealed class SettingsDocumentSigningSettings : IDocumentSigningSettings
{
    public const string DefaultRecipientRole = "Hotel";

    private static readonly IReadOnlyDictionary<string, string> RoleKeys = new Dictionary<string, string>
    {
        [SigningProviders.PandaDoc] = AppSettingKeys.DocumentSigningRecipientRole,
        [SigningProviders.DocuSign] = AppSettingKeys.DocuSignRecipientRole,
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
        var key = RoleKeys[name];
        var role = (await _db.AppSettings.AsNoTracking().Where(s => s.Key == key).Select(s => s.Value).FirstOrDefaultAsync(ct))?.Trim();
        return new DocumentSigningSettings(
            name == SigningProviders.PandaDoc ? AppSecrets.Usable(_configuration[AppSecrets.DocumentSigningApiKey]) : string.Empty,
            string.IsNullOrEmpty(role) ? DefaultRecipientRole : role);
    }
}
