using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Secrets;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Reads the mailbox-import settings on every call. Whether the mailbox is polled and how often are on the Settings page (the
/// database); the address, host, port, sign-in and credentials come from configuration (Key Vault in Azure).
/// </summary>
public sealed class SettingsMailboxImportSettings : IMailboxImportSettings
{
    private static readonly string[] SettingsKeys = [AppSettingKeys.MailboxImportEnabled, AppSettingKeys.MailboxImportPollMinutes];

    private readonly IApplicationDbContext _db;
    private readonly IConfiguration _configuration;

    public SettingsMailboxImportSettings(IApplicationDbContext db, IConfiguration configuration)
    {
        _db = db;
        _configuration = configuration;
    }

    public async Task<MailboxImportSettings> GetAsync(CancellationToken ct)
    {
        var rows = await _db.AppSettings.AsNoTracking()
            .Where(s => SettingsKeys.Contains(s.Key))
            .ToDictionaryAsync(s => s.Key, s => s.Value.Trim(), ct);
        string Setting(string key) => rows.GetValueOrDefault(key) ?? string.Empty;
        string Get(string key) => AppSecrets.Usable(_configuration[key]);

        var address = Get(AppSecrets.MailboxImportAddress);
        var username = Get(AppSecrets.MailboxImportUsername);
        return new MailboxImportSettings(
            Enabled: string.Equals(Setting(AppSettingKeys.MailboxImportEnabled), "true", StringComparison.OrdinalIgnoreCase),
            Address: address,
            Host: Get(AppSecrets.MailboxImportHost),
            Port: PositiveIntOr(Get(AppSecrets.MailboxImportPort), MailboxImportSettings.DefaultPort),
            Username: username.Length == 0 ? address : username,
            Password: Get(AppSecrets.MailboxImportPassword),
            PollMinutes: PositiveIntOr(Setting(AppSettingKeys.MailboxImportPollMinutes), MailboxImportSettings.DefaultPollMinutes),
            UseOAuth: string.Equals(Get(AppSecrets.MailboxImportAuthMethod), AppSettingKeys.AuthMethodOAuth, StringComparison.OrdinalIgnoreCase));
    }

    private static int PositiveIntOr(string raw, int fallback) => int.TryParse(raw, out var n) && n >= 1 ? n : fallback;
}
