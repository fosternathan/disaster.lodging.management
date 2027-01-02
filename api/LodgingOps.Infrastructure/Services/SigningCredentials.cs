using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Secrets;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// The signing tools' credentials, read on every call so a change needs no restart. A value saved on the Settings page wins (secrets are
/// stored encrypted); a blank one falls back to configuration (Key Vault in Azure, user secrets locally).
/// </summary>
public sealed class SigningCredentials(IApplicationDbContext db, IConfiguration configuration, ISecretProtector? protector = null)
{
    private static readonly IReadOnlyDictionary<string, string> SettingByConfigKey = new Dictionary<string, string>
    {
        [AppSecrets.DocumentSigningApiKey] = AppSettingKeys.PandaDocApiKey,
        [AppSecrets.DocuSignEnvironment] = AppSettingKeys.DocuSignEnvironment,
        [AppSecrets.DocuSignIntegrationKey] = AppSettingKeys.DocuSignIntegrationKey,
        [AppSecrets.DocuSignUserId] = AppSettingKeys.DocuSignUserId,
        [AppSecrets.DocuSignAccountId] = AppSettingKeys.DocuSignAccountId,
        [AppSecrets.DocuSignPrivateKey] = AppSettingKeys.DocuSignPrivateKey,
    };

    /// <param name="configKeys">The <see cref="AppSecrets"/> configuration keys wanted.</param>
    /// <returns>Each key's value; empty when it is set nowhere.</returns>
    public async Task<IReadOnlyDictionary<string, string>> ReadAsync(CancellationToken ct, params string[] configKeys)
    {
        var settings = configKeys.Select(k => SettingByConfigKey[k]).ToList();
        var saved = await db.AppSettings.AsNoTracking().Where(s => settings.Contains(s.Key)).ToDictionaryAsync(s => s.Key, s => s.Value, ct);
        return configKeys.ToDictionary(k => k, k =>
        {
            var value = saved.GetValueOrDefault(SettingByConfigKey[k]) ?? string.Empty;
            if (SecretValue.IsProtected(value)) value = protector?.Unprotect(value) ?? string.Empty;
            return AppSecrets.Usable(value) is { Length: > 0 } usable ? usable : AppSecrets.Usable(configuration[k]);
        });
    }
}
