using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Secrets;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Reads the document signing settings on every call: each tool's hotel recipient role, and the PandaDoc API key (see <see cref="SigningCredentials"/>).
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
    private readonly SigningCredentials _credentials;

    public SettingsDocumentSigningSettings(IApplicationDbContext db, IConfiguration configuration, ISecretProtector? protector = null)
    {
        _db = db;
        _credentials = new SigningCredentials(db, configuration, protector);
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
            name == SigningProviders.PandaDoc ? (await _credentials.ReadAsync(ct, AppSecrets.DocumentSigningApiKey))[AppSecrets.DocumentSigningApiKey] : string.Empty,
            string.IsNullOrEmpty(role) ? DefaultRecipientRole : role);
    }
}
