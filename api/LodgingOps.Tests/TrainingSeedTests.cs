using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Tests;

public class TrainingSeedTests
{
    [Theory]
    [InlineData(2026, 6, 30, 2026)]
    [InlineData(2026, 7, 1, 2027)]
    [InlineData(2026, 11, 9, 2027)]
    [InlineData(2027, 1, 15, 2027)]
    public void Fiscal_year_starts_in_july_and_is_named_for_the_year_it_ends(int year, int month, int day, int expected)
        => Assert.Equal(expected, DatabaseSeeder.CurrentFiscalYear(new DateOnly(year, month, day)));

    [Fact]
    public async Task Creates_the_requested_number_of_99x_disaster_responses_for_the_current_fiscal_year()
    {
        await using var db = TestDbContextFactory.Create();

        var created = await DatabaseSeeder.SeedTrainingAsync(db, 3, new DateOnly(2026, 11, 9));

        Assert.Equal(3, created);
        var drs = await db.DisasterResponses.OrderBy(d => d.DrNumber).ToListAsync();
        Assert.Equal(["991-27", "992-27", "993-27"], drs.Select(d => d.DroNumber));
    }

    [Fact]
    public async Task Training_data_includes_every_lookup_including_the_states_and_territories()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedTrainingAsync(db, 1, new DateOnly(2026, 11, 9));

        Assert.Equal(LookupDefaults.All.Count, await db.LookupValues.CountAsync());
        Assert.Equal(56, await db.LookupValues.CountAsync(l => l.Category == LookupCategory.State));
    }

    [Fact]
    public async Task Clears_existing_data_and_can_be_rerun()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, 123, 2027);

        await DatabaseSeeder.SeedTrainingAsync(db, 2, new DateOnly(2026, 11, 9));
        var created = await DatabaseSeeder.SeedTrainingAsync(db, 3, new DateOnly(2026, 11, 9));

        Assert.Equal(3, created);
        var drs = await db.DisasterResponses.OrderBy(d => d.DrNumber).ToListAsync();
        Assert.Equal(["991-27", "992-27", "993-27"], drs.Select(d => d.DroNumber));
    }

    [Fact]
    public async Task Sequence_past_nine_continues_as_99_followed_by_the_number()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedTrainingAsync(db, 10, new DateOnly(2026, 11, 9));

        Assert.True(await db.DisasterResponses.AnyAsync(d => d.DrNumber == 9910));
    }
}
