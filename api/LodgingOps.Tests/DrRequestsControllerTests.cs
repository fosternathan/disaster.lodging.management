using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class DrRequestsControllerTests
{
    private const string Me = "dr.user@example.org";

    private static DrRequestsController As(ApplicationDbContext db, AppRole role = AppRole.DrUser, string user = Me) =>
        new(db, new TestCurrentUser(role, user), new RequestIdGenerator(db));

    private static void Assign(ApplicationDbContext db, DisasterResponse dr, string email = Me)
    {
        db.DisasterResponseUsers.Add(new DisasterResponseUser { DisasterResponseId = dr.Id, UserEmail = email.ToLowerInvariant() });
        db.SaveChanges();
    }

    private static DrRequestIntakeDto Intake(string? submitter = "Pat Submitter", string? responders = null, string? group = null) =>
        new(submitter, "555-0100", null, "Tampa, FL", null, null, null, null, null, null, null, responders, group, null, null, null, null, null, null, null);

    private static SubmitDrRequestDto ClientSubmit(int drId, int? clientId = null, DrNewClientDto? newClient = null,
        string type = LodgingRequestActionType.New, DrRequestIntakeDto? intake = null) =>
        new(drId, false, type, clientId, newClient, new DateOnly(2026, 11, 20), 2, false, 7, "note", intake ?? Intake());

    private static SubmitDrRequestDto StaffSubmit(int drId, string responders = "A One, B Two, C Three", string? group = "MC/SH") =>
        new(drId, true, LodgingRequestActionType.Modification, null, null, new DateOnly(2026, 11, 20), 0, false, 0, null, Intake(responders: responders, group: group));

    private static DrNewClientDto NewHoh(string first = "Hannah", string last = "Household") => new(first, last, "RC-1", 3, 1, "Dog", 1);

    [Fact]
    public async Task Only_dr_users_can_use_the_api()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);

        foreach (var role in new[] { AppRole.Viewer, AppRole.FullAccess, AppRole.Admin })
        {
            var c = As(db, role);
            Assert.Equal(403, StatusOf(await c.GetDisasterResponses(default)));
            Assert.Equal(403, StatusOf(await c.GetAll(null, default)));
            Assert.Equal(403, StatusOf(await c.Submit(ClientSubmit(dr.Id, newClient: NewHoh()), default)));
        }
    }

    [Fact]
    public async Task Lists_only_open_assigned_disaster_responses_with_their_flags()
    {
        await using var db = TestDbContextFactory.Create();
        var mine = Seed.DisasterResponse(db, 1, 2026);
        mine.AllowStaffRequests = false;
        var closed = Seed.DisasterResponse(db, 2, 2026, DisasterResponseStatus.Closed);
        Seed.DisasterResponse(db, 3, 2026); // not assigned
        db.SaveChanges();
        Assign(db, mine);
        Assign(db, closed);

        var list = ValueOf(await As(db).GetDisasterResponses(default));

        var only = Assert.Single(list);
        Assert.Equal(mine.Id, only.Id);
        Assert.False(only.AllowStaffRequests);
        Assert.True(only.AllowClientRequests);
    }

    private sealed class AdminActingAsDrUser : LodgingOps.Application.Abstractions.ICurrentUserService
    {
        public string UserName => Me;
        public AppRole Role => AppRole.DrUser;
        public bool ActualAdmin => true;
    }

    [Fact]
    public async Task An_admin_acting_as_dr_user_sees_only_assigned_disaster_responses()
    {
        await using var db = TestDbContextFactory.Create();
        var mine = Seed.DisasterResponse(db, 1);
        Seed.DisasterResponse(db, 2); // not assigned
        Assign(db, mine);

        var controller = new DrRequestsController(db, new AdminActingAsDrUser(), new RequestIdGenerator(db));

        Assert.Equal(mine.Id, Assert.Single(ValueOf(await controller.GetDisasterResponses(default))).Id);
    }

    [Fact]
    public async Task Assignment_email_match_is_case_insensitive()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);

        Assert.Single(ValueOf(await As(db, user: "Dr.User@Example.org").GetDisasterResponses(default)));
    }

    [Fact]
    public async Task Submit_with_a_new_head_of_household_creates_the_client_and_a_new_request()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);

        var created = ValueOf(await As(db).Submit(ClientSubmit(dr.Id, newClient: NewHoh()), default));

        Assert.Equal("123-26C-Household-01", created.RequestId);
        Assert.Equal(LodgingRequestStatus.Validate, created.Status);
        Assert.False(db.LodgingRequests.Single(l => l.Id == created.Id).IncludeOnReservationReport);
        Assert.False(created.IsStaff);
        Assert.Equal("Household, Hannah", created.ClientName);
        Assert.Equal("Pat Submitter", created.Intake!.SubmitterName);
        var client = Assert.Single(db.Clients);
        Assert.Equal(ClientStatus.New, client.Status);
        Assert.Equal(dr.Id, client.DisasterResponseId);
        Assert.Equal(Me, db.LodgingRequests.Single().RequestorEmail);
        Assert.Equal("Pat Submitter", db.LodgingRequests.Single().RequestorName);
    }

    [Fact]
    public async Task Submit_stores_every_form_answer_in_the_request_notes_html_encoded()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);
        var dto = ClientSubmit(dr.Id, newClient: NewHoh() with { PetTypes = "Dog <b>&</b> Cat", NumberOfPets = 2 },
            intake: Intake() with { DesiredLocation = "Tampa, FL", MultiRoomReason = "ADA Compliance", MultiRoomSupportingReason = "Service Animal" }) with
        { Notes = "Line one" + (char)10 + "line <script>x</script>" };

        ValueOf(await As(db).Submit(dto, default));

        var notes = db.LodgingRequests.Single().Notes!;
        Assert.Contains("<strong>Head of Household:</strong> Household, Hannah", notes);
        Assert.Contains("RC Care case number:</strong> RC-1", notes);
        Assert.Contains("People in household:</strong> 3", notes);
        Assert.Contains("Pet type(s):</strong> Dog &lt;b&gt;&amp;&lt;/b&gt; Cat", notes);
        Assert.Contains("Housed at / desired location:</strong> Tampa, FL", notes);
        Assert.Contains("Why multiple rooms:</strong> ADA Compliance", notes);
        Assert.Contains("Submitted by:</strong> Pat Submitter, 555-0100, " + Me, notes);
        Assert.Contains("Line one<br>line &lt;script&gt;x&lt;/script&gt;", notes);
        Assert.DoesNotContain("<script>", notes);
    }

    [Fact]
    public async Task Staff_submission_notes_carry_the_responder_and_flight_details()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);
        var dto = StaffSubmit(dr.Id, "A One, B Two") with
        {
            Intake = Intake(responders: "A One, B Two", group: "MC/SH") with { NewWorkLocation = "Miami", NightShift = true, AirTravel = true, Airport = "MIA", FlightDeparture = "3/30 7am" },
        };

        var created = ValueOf(await As(db).Submit(dto, default));

        Assert.Contains("Responder name(s):</strong> A One, B Two", created.Notes);
        Assert.Contains("Group / Activity:</strong> MC/SH", created.Notes);
        Assert.Contains("New work location:</strong> Miami", created.Notes);
        Assert.Contains("Working night shift:</strong> Yes", created.Notes);
        Assert.Contains("Airport:</strong> MIA", created.Notes);
        Assert.Contains("Flight departure:</strong> 3/30 7am", created.Notes);
    }

    [Fact]
    public async Task Submit_with_an_existing_client_reuses_it()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);
        var client = Seed.Client(db, dr, "Jones");

        var created = ValueOf(await As(db).Submit(ClientSubmit(dr.Id, clientId: client.Id, type: LodgingRequestActionType.Extension), default));

        Assert.Equal("Jones, Alex", created.ClientName);
        Assert.Single(db.Clients);
        Assert.Equal(LodgingRequestActionType.Extension, created.ActionType);
    }

    [Fact]
    public async Task Submit_rejects_a_client_from_another_disaster_response()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, 1);
        var other = Seed.DisasterResponse(db, 2);
        Assign(db, dr);
        var foreign = Seed.Client(db, other);

        Assert.Equal(400, StatusOf(await As(db).Submit(ClientSubmit(dr.Id, clientId: foreign.Id), default)));
        Assert.Empty(db.LodgingRequests);
    }

    [Fact]
    public async Task Submit_requires_a_client_selection_or_a_new_name()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);

        Assert.Equal(400, StatusOf(await As(db).Submit(ClientSubmit(dr.Id), default)));
        Assert.Equal(400, StatusOf(await As(db).Submit(ClientSubmit(dr.Id, newClient: NewHoh(first: " ")), default)));
    }

    [Fact]
    public async Task Staff_submission_counts_rooms_from_the_responder_names()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);

        var created = ValueOf(await As(db).Submit(StaffSubmit(dr.Id, "A One, B Two\nC Three"), default));

        Assert.True(created.IsStaff);
        Assert.Equal(0, created.NumberOfRooms);
        Assert.Equal(3, db.LodgingRequests.Single().StaffRoomsNeeded);
        Assert.Empty(db.Clients);
    }

    [Fact]
    public async Task Staff_submission_keeps_conference_rooms_apart_from_the_room_count()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);

        ValueOf(await As(db).Submit(StaffSubmit(dr.Id, "A One, B Two") with { StaffConferenceRoomsNeeded = 2 }, default));

        var saved = db.LodgingRequests.Single();
        Assert.Equal(2, saved.StaffConferenceRoomsNeeded);
        Assert.Equal(0, saved.NumberOfRooms);
        Assert.Contains("Conference rooms needed:</strong> 2", saved.Notes);
    }

    [Fact]
    public async Task Staff_submission_requires_responders_group_and_submitter()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);

        Assert.Equal(400, StatusOf(await As(db).Submit(StaffSubmit(dr.Id, responders: " "), default)));
        Assert.Equal(400, StatusOf(await As(db).Submit(StaffSubmit(dr.Id, group: null), default)));
        Assert.Equal(400, StatusOf(await As(db).Submit(ClientSubmit(dr.Id, newClient: NewHoh(), intake: Intake(submitter: " ")), default)));
    }

    [Fact]
    public async Task Submit_is_refused_for_an_unassigned_closed_or_disabled_disaster_response()
    {
        await using var db = TestDbContextFactory.Create();
        var unassigned = Seed.DisasterResponse(db, 1);
        var closed = Seed.DisasterResponse(db, 2, 2026, DisasterResponseStatus.Closed);
        var noStaff = Seed.DisasterResponse(db, 3);
        var noClient = Seed.DisasterResponse(db, 4);
        noStaff.AllowStaffRequests = false;
        noClient.AllowClientRequests = false;
        db.SaveChanges();
        Assign(db, closed);
        Assign(db, noStaff);
        Assign(db, noClient);
        var c = As(db);

        Assert.Equal(403, StatusOf(await c.Submit(ClientSubmit(unassigned.Id, newClient: NewHoh()), default)));
        Assert.Equal(400, StatusOf(await c.Submit(ClientSubmit(closed.Id, newClient: NewHoh()), default)));
        Assert.Equal(400, StatusOf(await c.Submit(StaffSubmit(noStaff.Id), default)));
        Assert.Equal(400, StatusOf(await c.Submit(ClientSubmit(noClient.Id, newClient: NewHoh()), default)));
        Assert.Equal(201, StatusOf(await c.Submit(ClientSubmit(noStaff.Id, newClient: NewHoh()), default)));
        Assert.Equal(201, StatusOf(await c.Submit(StaffSubmit(noClient.Id), default)));
    }

    [Fact]
    public async Task Request_types_are_limited_per_kind()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        Assign(db, dr);

        var cancel = ClientSubmit(dr.Id, newClient: NewHoh(), type: LodgingRequestActionType.Cancellation);
        Assert.Equal(400, StatusOf(await As(db).Submit(cancel, default)));
        Assert.Equal(400, StatusOf(await As(db).Submit(StaffSubmit(dr.Id) with { ActionType = LodgingRequestActionType.LockOut }, default)));
    }

    [Fact]
    public async Task Dr_users_see_every_submission_on_their_disaster_responses_but_no_others()
    {
        await using var db = TestDbContextFactory.Create();
        var shared = Seed.DisasterResponse(db, 1);
        var other = Seed.DisasterResponse(db, 2);
        Assign(db, shared);
        Assign(db, shared, "colleague@example.org");
        Assign(db, other, "colleague@example.org");

        var colleague = As(db, user: "colleague@example.org");
        var theirs = ValueOf(await colleague.Submit(ClientSubmit(shared.Id, newClient: NewHoh("A", "Alpha")), default));
        var hidden = ValueOf(await colleague.Submit(ClientSubmit(other.Id, newClient: NewHoh("B", "Beta")), default));

        var seen = ValueOf(await As(db).GetAll(null, default));

        Assert.Equal(theirs.Id, Assert.Single(seen).Id);
        Assert.Equal(theirs.Id, ValueOf(await As(db).GetById(theirs.Id, default)).Id);
        Assert.Equal(404, StatusOf(await As(db).GetById(hidden.Id, default)));
    }

    [Fact]
    public async Task Clients_are_only_listed_for_assigned_disaster_responses_without_extra_detail()
    {
        await using var db = TestDbContextFactory.Create();
        var mine = Seed.DisasterResponse(db, 1);
        var other = Seed.DisasterResponse(db, 2);
        Assign(db, mine);
        Seed.Client(db, mine, "Zed", "Zoe");
        Seed.Client(db, mine, "Abe", "Al");
        Seed.Client(db, other, "Nope");

        var list = ValueOf(await As(db).GetClients(mine.Id, default));

        Assert.Equal(["Abe", "Zed"], list.Select(c => c.LastName));
        Assert.Equal(403, StatusOf(await As(db).GetClients(other.Id, default)));
    }

    [Fact]
    public void There_is_no_way_for_a_dr_user_to_edit_or_delete()
    {
        var verbs = typeof(DrRequestsController).GetMethods()
            .Where(m => m.DeclaringType == typeof(DrRequestsController))
            .SelectMany(m => m.GetCustomAttributes(typeof(Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute), true).Cast<Microsoft.AspNetCore.Mvc.Routing.HttpMethodAttribute>())
            .SelectMany(a => a.HttpMethods).ToList();

        Assert.DoesNotContain("PUT", verbs);
        Assert.DoesNotContain("PATCH", verbs);
        Assert.DoesNotContain("DELETE", verbs);
    }

    [Fact]
    public async Task Admins_assign_users_to_a_disaster_response_and_set_the_request_flags()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var admin = new DisasterResponsesController(db, new TestCurrentUser(AppRole.Admin));

        var set = ValueOf(await admin.SetUsers(dr.Id, new SetDisasterResponseUsersDto([" B@X.org ", "a@x.org", "A@x.org", ""]), default));
        Assert.Equal(["a@x.org", "b@x.org"], set.Emails);

        var shrunk = ValueOf(await admin.SetUsers(dr.Id, new SetDisasterResponseUsersDto(["b@x.org", "c@x.org"]), default));
        Assert.Equal(["b@x.org", "c@x.org"], shrunk.Emails);
        Assert.Equal(["b@x.org", "c@x.org"], ValueOf(await admin.GetUsers(dr.Id, default)).Emails);

        Assert.Equal(2, ValueOf(await admin.GetAll(default)).Single().UserCount);
        Assert.Equal(2, ValueOf(await admin.GetById(dr.Id, default)).UserCount);

        Assert.Equal(400, StatusOf(await admin.SetUsers(dr.Id, new SetDisasterResponseUsersDto(["not-an-email"]), default)));

        var updated = ValueOf(await admin.Update(dr.Id, new UpsertDisasterResponseDto("Test DR", 123, 2026, DisasterResponseStatus.Open, AllowStaffRequests: false, AllowClientRequests: true), default));
        Assert.False(updated.AllowStaffRequests);
        Assert.True(updated.AllowClientRequests);
    }

    [Theory]
    [InlineData(AppRole.Viewer)]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.DrUser)]
    public async Task Only_admins_manage_disaster_response_users(AppRole role)
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = new DisasterResponsesController(db, new TestCurrentUser(role));

        await PolicyAssert.Forbids(role, typeof(DisasterResponsesController), nameof(DisasterResponsesController.GetUsers));
        await PolicyAssert.Forbids(role, typeof(DisasterResponsesController), nameof(DisasterResponsesController.SetUsers));
    }
}
