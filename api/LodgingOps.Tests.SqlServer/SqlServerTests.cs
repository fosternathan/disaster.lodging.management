using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests.SqlServer;

/// <summary>
/// What the in-memory provider cannot show: the migrations apply to an empty server and match the model, row versions are generated and
/// enforced, and the SQL the queries translate to actually runs.
/// </summary>
[Collection(SqlServerCollection.Name)]
public class SqlServerTests(SqlServerFixture sql)
{
    [Fact]
    public async Task The_migrations_build_the_database_the_model_describes()
    {
        await using var db = await sql.CreateDatabaseAsync();

        Assert.Empty(await db.Database.GetPendingMigrationsAsync());
        Assert.False(db.Database.HasPendingModelChanges(), "The model has changes no migration covers; add a migration.");
    }

    [Fact]
    public async Task The_built_in_lookup_values_are_seeded()
    {
        await using var db = await sql.CreateDatabaseAsync();

        Assert.NotEmpty(await db.Set<LodgingOps.Domain.Entities.LookupValue>().ToListAsync());
    }

    [Fact]
    public async Task A_row_version_is_generated_and_changes_on_every_save()
    {
        await using var db = await sql.CreateDatabaseAsync();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr);
        await db.SaveChangesAsync();
        var first = (byte[])db.Entry(client).Property("RowVersion").CurrentValue!;

        client.FirstName = "Changed";
        await db.SaveChangesAsync();
        var second = (byte[])db.Entry(client).Property("RowVersion").CurrentValue!;

        Assert.NotEmpty(first);
        Assert.NotEqual(first, second);
    }

    [Fact]
    public async Task Saving_with_a_stale_row_version_is_refused_by_the_database()
    {
        await using var db = await sql.CreateDatabaseAsync();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr);
        await db.SaveChangesAsync();
        var staleToken = Convert.ToBase64String((byte[])db.Entry(client).Property("RowVersion").CurrentValue!);

        // Someone else saves first.
        await using (var other = SqlServerFixture.Another(db))
        {
            var theirs = await other.Set<LodgingOps.Domain.Entities.Client>().SingleAsync(c => c.Id == client.Id);
            theirs.FirstName = "Theirs";
            await other.SaveChangesAsync();
        }

        // My edit arrives on a fresh request (its own context) carrying the token I read earlier.
        await using var mine = SqlServerFixture.Another(db);
        var controller = new ClientsController(mine, new TestCurrentUser());
        var result = await controller.Update(client.Id, new UpsertClientDto(dr.Id, "Mine", "Smith", null, null, null, null, null, null, 1, 0, 0, null, null, null, null, false, 1, 1) { RowVersion = staleToken }, default);

        Assert.Equal(409, StatusOf(result));
    }

    [Fact]
    public async Task The_home_figures_query_runs_in_sql()
    {
        await using var db = await sql.CreateDatabaseAsync();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var contract = Seed.Contract(db, dr, hotel, 1, start: today.AddDays(-1), end: today.AddDays(1));
        var request = Seed.LodgingRequest(db, dr, "S1", contract: contract);
        request.StaffRoomsNeeded = 3;
        await db.SaveChangesAsync();

        var figures = ValueOf(await new HomeController(db).GetFigures(default));

        Assert.Equal(1, figures.ActiveContracts);
        Assert.Equal(3, figures.ActiveStaffRooms);
    }
}
