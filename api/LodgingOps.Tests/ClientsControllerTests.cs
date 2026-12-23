using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class ClientsControllerTests
{
    internal static UpsertClientDto Dto(int drId, string first = "Alex", string last = "Smith", int people = 1, int rooms = 1,
        DateOnly? checkIn = null, DateOnly? checkOut = null, DateOnly? lockout = null) =>
        new(drId, first, last, null, checkIn, checkOut, lockout, null, null, people, 0, 0, null, null, null, null, false, 1, rooms);

    private static readonly DateOnly Day1 = new(2026, 11, 1);

    [Theory]
    [InlineData(AppRole.FullAccess)]
    [InlineData(AppRole.Admin)]
    public async Task Editors_can_create_a_client_which_starts_as_New(AppRole role)
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = new ClientsController(db, new TestCurrentUser(role));

        var result = await controller.Create(Dto(dr.Id), default);

        Assert.Equal(201, StatusOf(result));
        var client = ValueOf(result);
        Assert.Equal(ClientStatus.New, client.Status);
        Assert.Equal("123-26 — Test DR", client.DisasterResponseName);
    }

    [Fact]
    public async Task Viewers_cannot_create_update_or_delete()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr);
        var controller = new ClientsController(db, new TestCurrentUser(AppRole.Viewer));

        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ClientsController), nameof(ClientsController.Create));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ClientsController), nameof(ClientsController.Update));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ClientsController), nameof(ClientsController.Delete));
    }

    public static TheoryData<UpsertClientDto, string> InvalidClients => new()
    {
        { Dto(1, first: ""), "First name and last name are required." },
        { Dto(1, last: " "), "First name and last name are required." },
        { Dto(0), "A Disaster Response must be selected." },
        { Dto(1, people: 0), "Number of people must be greater than zero." },
        { Dto(1, rooms: 0), "Number of rooms must be greater than zero." },
        { Dto(1, checkOut: Day1), "Check-out date cannot be set without a check-in date." },
        { Dto(1, lockout: Day1), "Lockout date cannot be set without a check-in date." },
        { Dto(1, checkIn: Day1), "Check-in date requires at least one room to be assigned via a Lodging Request first." },
        { Dto(1) with { NeedsAdaRoom = true }, "A note is required when the Client needs an ADA room." },
        { Dto(1) with { NeedsAdaRoom = true, Notes = "<p><br></p>" }, "A note is required when the Client needs an ADA room." },
    };

    [Theory]
    [MemberData(nameof(InvalidClients))]
    public async Task Create_validates_the_client(UpsertClientDto dto, string message)
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new ClientsController(db, new TestCurrentUser());

        var result = await controller.Create(dto, default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal(message, MessageOf(result));
    }

    private static async Task<(LodgingOps.Infrastructure.Persistence.ApplicationDbContext db, int drId, int clientId)> ClientWithAssignedRoom()
    {
        var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr);
        var request = Seed.LodgingRequest(db, dr, "123-26C-Smith-01", client);
        request.NumberSingleRoomsAssigned = 1;
        await db.SaveChangesAsync();
        return (db, dr.Id, client.Id);
    }

    [Fact]
    public async Task Status_is_Assigned_once_a_room_is_assigned_but_not_checked_in()
    {
        var (db, drId, clientId) = await ClientWithAssignedRoom();
        await using var _ = db;

        var result = await new ClientsController(db, new TestCurrentUser()).Update(clientId, Dto(drId), default);

        Assert.Equal(ClientStatus.Assigned, ValueOf(result).Status);
    }

    [Fact]
    public async Task Status_follows_lockout_then_checkout_then_checkin_precedence()
    {
        var (db, drId, clientId) = await ClientWithAssignedRoom();
        await using var _ = db;
        var controller = new ClientsController(db, new TestCurrentUser());

        Assert.Equal(ClientStatus.CheckedIn, ValueOf(await controller.Update(clientId, Dto(drId, checkIn: Day1), default)).Status);
        Assert.Equal(ClientStatus.CheckedOut, ValueOf(await controller.Update(clientId, Dto(drId, checkIn: Day1, checkOut: Day1.AddDays(3)), default)).Status);
        Assert.Equal(ClientStatus.LockedOut, ValueOf(await controller.Update(clientId, Dto(drId, checkIn: Day1, checkOut: Day1.AddDays(3), lockout: Day1.AddDays(2)), default)).Status);
    }

    [Fact]
    public async Task Update_returns_not_found_for_unknown_client()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);

        Assert.Equal(404, StatusOf(await new ClientsController(db, new TestCurrentUser()).Update(999, Dto(dr.Id), default)));
    }

    [Fact]
    public async Task Delete_hides_a_client_even_while_lodging_requests_are_attached()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr);
        Seed.LodgingRequest(db, dr, "123-26C-Smith-01", client);

        var result = await new ClientsController(db, new TestCurrentUser()).Delete(client.Id, default);

        Assert.Equal(204, StatusOf(result));
        Assert.True(db.Clients.Single().IsHidden);
    }

    [Fact]
    public async Task Delete_hides_a_client()
    {
        await using var db = TestDbContextFactory.Create();
        var client = Seed.Client(db, Seed.DisasterResponse(db));

        Assert.Equal(204, StatusOf(await new ClientsController(db, new TestCurrentUser()).Delete(client.Id, default)));
        Assert.True(db.Clients.Single().IsHidden);
    }

    [Fact]
    public async Task GetAll_filters_by_disaster_response_orders_by_last_name_and_reports_initial_request()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, 1);
        var other = Seed.DisasterResponse(db, 2);
        var zed = Seed.Client(db, dr, "Zed");
        Seed.Client(db, dr, "Adams");
        Seed.Client(db, other, "Other");
        Seed.LodgingRequest(db, dr, "1-26C-Zed-02", zed, requestDate: new DateOnly(2026, 11, 5));
        Seed.LodgingRequest(db, dr, "1-26C-Zed-01", zed, requestDate: new DateOnly(2026, 11, 1));

        var clients = ValueOf(await new ClientsController(db, new TestCurrentUser(AppRole.Viewer)).GetAll(dr.Id, default));

        Assert.Equal(["Adams", "Zed"], clients.Select(c => c.LastName));
        Assert.Equal("1-26C-Zed-01", clients[1].InitialLodgingRequestId);
    }
}
