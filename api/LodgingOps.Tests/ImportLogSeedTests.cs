using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Tests;

public class ImportLogSeedTests
{
    [Fact]
    public async Task Test_data_seeds_an_import_log_entry_for_every_outcome()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var outcomes = await db.ImportLog.Select(l => l.Outcome).Distinct().ToListAsync();
        Assert.Equal(Enum.GetValues<ImportOutcome>().OrderBy(o => o), outcomes.OrderBy(o => o));
    }

    [Fact]
    public async Task Seeded_entries_have_unique_message_ids_and_sensible_times()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var entries = await db.ImportLog.AsNoTracking().ToListAsync();
        Assert.Equal(entries.Count, entries.Select(e => e.MessageId).Distinct().Count());
        Assert.All(entries, e =>
        {
            Assert.True(e.ReceivedAtUtc < e.ProcessedAtUtc);
            Assert.True(e.ProcessedAtUtc <= DateTime.UtcNow);
            Assert.False(string.IsNullOrWhiteSpace(e.Message));
        });
    }

    [Fact]
    public async Task Seeded_entries_point_at_the_right_disaster_responses_and_requests()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var drs = await db.DisasterResponses.AsNoTracking().ToDictionaryAsync(d => d.Id);
        var requestIds = await db.LodgingRequests.AsNoTracking().Select(r => r.RequestId).ToListAsync();
        var entries = await db.ImportLog.AsNoTracking().ToListAsync();

        // Imported and duplicate entries reference requests that exist in the seed data.
        Assert.All(entries.Where(e => e.RequestId is not null), e => Assert.Contains(e.RequestId!, requestIds));
        Assert.All(entries.Where(e => e.Outcome == ImportOutcome.Imported), e => Assert.NotNull(e.RequestId));

        // The DR-state outcomes use a DR that really is in that state.
        var notOpen = drs[entries.Single(e => e.Outcome == ImportOutcome.DrNotOpen).DisasterResponseId!.Value];
        Assert.Equal(DisasterResponseStatus.Closed, notOpen.Status);

        var notEnabled = drs[entries.Single(e => e.Outcome == ImportOutcome.ImportNotEnabled).DisasterResponseId!.Value];
        Assert.Equal(DisasterResponseStatus.Open, notEnabled.Status);
        Assert.DoesNotContain(await db.DisasterResponseFeatureFlags.ToListAsync(), f => f.DisasterResponseId == notEnabled.Id && f.IsEnabled);

        // Emails that could not be tied to a DR have none.
        Assert.All(entries.Where(e => e.Outcome is ImportOutcome.DrNotFound or ImportOutcome.Ignored), e => Assert.Null(e.DisasterResponseId));
        Assert.All(entries.Where(e => e.Outcome is not (ImportOutcome.DrNotFound or ImportOutcome.Ignored)), e => Assert.NotNull(e.DisasterResponseId));
    }

    [Fact]
    public async Task Seeding_twice_does_not_duplicate_the_import_log()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);
        var first = await db.ImportLog.CountAsync();
        await DatabaseSeeder.SeedAsync(db);

        Assert.Equal(first, await db.ImportLog.CountAsync());
    }

    [Fact]
    public async Task Resetting_to_training_data_clears_the_import_log()
    {
        await using var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        Assert.NotEmpty(db.ImportLog);

        await DatabaseSeeder.SeedTrainingAsync(db, 2, new DateOnly(2026, 11, 13));

        Assert.Empty(db.ImportLog);
    }
}
