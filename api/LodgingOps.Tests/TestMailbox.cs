using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Tests;

/// <summary>Builds the mailbox-import reader over an in-memory database seeded with the given Settings-page rows.</summary>
internal static class TestMailbox
{
    public static SettingsMailboxImportSettings Reader(IConfiguration? config = null, params (string Key, string Value)[] settings)
    {
        var db = TestDbContextFactory.Create();
        foreach (var (key, value) in settings) db.AppSettings.Add(new AppSetting { Key = key, Value = value });
        db.SaveChanges();
        return new SettingsMailboxImportSettings(db, config ?? TestConfiguration.Of());
    }
}
