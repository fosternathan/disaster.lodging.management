using LodgingOps.Api.Auth;
using LodgingOps.Api.Controllers;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class ImportLogControllerTests
{
    private const string Me = "dr.user@example.org";

    private static ImportLogController As(ApplicationDbContext db, AppRole role, string user = "unit-test") => new(db, new TestCurrentUser(role, user));

    private static void Log(ApplicationDbContext db, string subject, ImportOutcome outcome, int? drId, int minutesAgo = 0)
    {
        db.ImportLog.Add(new ImportLogEntry
        {
            MessageId = $"<{subject}>",
            Subject = subject,
            FromAddress = "a@example.org",
            Outcome = outcome,
            Message = "reason",
            DisasterResponseId = drId,
            ReceivedAtUtc = DateTime.UtcNow.AddMinutes(-minutesAgo),
            ProcessedAtUtc = DateTime.UtcNow.AddMinutes(-minutesAgo),
        });
        db.SaveChanges();
    }

    [Fact]
    public async Task Admins_see_every_entry_newest_first()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Log(db, "old", ImportOutcome.Rejected, dr.Id, minutesAgo: 10);
        Log(db, "new", ImportOutcome.Imported, dr.Id);
        Log(db, "no-dr", ImportOutcome.DrNotFound, null, minutesAgo: 5);

        var items = ValueOf(await As(db, AppRole.Admin).Get());

        Assert.Equal(["new", "no-dr", "old"], items.Select(i => i.Subject));
        Assert.Equal("reason", items[0].Message);
        Assert.Equal(ImportOutcome.Imported, items[0].Outcome);
        Assert.Equal($"{dr.DroNumber} {dr.Name}", items[0].DisasterResponse);
        Assert.Null(items[1].DisasterResponse); // not tied to a DR
    }

    [Fact]
    public async Task A_dr_user_sees_only_entries_for_their_assigned_disaster_responses()
    {
        await using var db = TestDbContextFactory.Create();
        var mine = Seed.DisasterResponse(db, 100);
        var other = Seed.DisasterResponse(db, 200);
        db.DisasterResponseUsers.Add(new DisasterResponseUser { DisasterResponseId = mine.Id, UserEmail = Me });
        db.SaveChanges();
        Log(db, "mine-rejected", ImportOutcome.DrNotOpen, mine.Id, minutesAgo: 2);
        Log(db, "mine-imported", ImportOutcome.Imported, mine.Id, minutesAgo: 1);
        Log(db, "other", ImportOutcome.Imported, other.Id);
        Log(db, "unknown-dr", ImportOutcome.DrNotFound, null);

        var items = ValueOf(await As(db, AppRole.DrUser, Me.ToUpperInvariant()).Get());

        Assert.Equal(["mine-imported", "mine-rejected"], items.Select(i => i.Subject));
    }

    [Fact]
    public async Task A_dr_user_with_no_assignments_sees_nothing()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Log(db, "x", ImportOutcome.Imported, dr.Id);

        Assert.Empty(ValueOf(await As(db, AppRole.DrUser, Me).Get()));
    }

    [Fact]
    public async Task A_dr_user_cannot_see_another_disaster_response_by_asking_for_it()
    {
        await using var db = TestDbContextFactory.Create();
        var mine = Seed.DisasterResponse(db, 100);
        var other = Seed.DisasterResponse(db, 200);
        db.DisasterResponseUsers.Add(new DisasterResponseUser { DisasterResponseId = mine.Id, UserEmail = Me });
        db.SaveChanges();
        Log(db, "other", ImportOutcome.Imported, other.Id);

        Assert.Empty(ValueOf(await As(db, AppRole.DrUser, Me).Get(disasterResponseId: other.Id)));
    }

    [Theory]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Viewer)]
    public async Task Staff_roles_can_read_the_import_log_but_see_every_entry_only_as_admins_do(AppRole role)
    {
        await using var db = TestDbContextFactory.Create();

        Assert.Equal(200, StatusOf(await As(db, role).Get()));
    }

    [Fact]
    public async Task Entries_can_be_filtered_by_outcome_and_disaster_response()
    {
        await using var db = TestDbContextFactory.Create();
        var a = Seed.DisasterResponse(db, 100);
        var b = Seed.DisasterResponse(db, 200);
        Log(db, "a-rejected", ImportOutcome.Rejected, a.Id);
        Log(db, "a-imported", ImportOutcome.Imported, a.Id);
        Log(db, "b-rejected", ImportOutcome.Rejected, b.Id);

        var rejected = ValueOf(await As(db, AppRole.Admin).Get(outcome: ImportOutcome.Rejected));
        var forA = ValueOf(await As(db, AppRole.Admin).Get(disasterResponseId: a.Id));

        Assert.Equal(["a-rejected", "b-rejected"], rejected.Select(i => i.Subject).Order());
        Assert.Equal(["a-imported", "a-rejected"], forA.Select(i => i.Subject).Order());
    }

    [Fact]
    public async Task Take_is_clamped_to_a_sensible_range()
    {
        await using var db = TestDbContextFactory.Create();
        Log(db, "1", ImportOutcome.Imported, null, minutesAgo: 2);
        Log(db, "2", ImportOutcome.Imported, null, minutesAgo: 1);

        Assert.Single(ValueOf(await As(db, AppRole.Admin).Get(take: 1)));
        Assert.Single(ValueOf(await As(db, AppRole.Admin).Get(take: -5)));
        Assert.Equal(2, ValueOf(await As(db, AppRole.Admin).Get(take: 999999)).Count);
    }

    [Fact]
    public void The_endpoint_is_open_to_the_dr_user_role()
    {
        var method = typeof(ImportLogController).GetMethod(nameof(ImportLogController.Get))!;

        Assert.True(method.IsDefined(typeof(AllowDrUserAttribute), true));
    }

    [Fact]
    public void Changes_made_with_no_web_request_are_attributed_to_the_mailbox_import()
    {
        var service = new ClaimsCurrentUserService(new HttpContextAccessor(), new RoleOverrideTests.Env("Test"));

        Assert.Equal(ClaimsCurrentUserService.SystemUserName, service.UserName);
        Assert.Equal("Mailbox Import", service.UserName);
    }
}

