using LodgingOps.Api.Controllers;
using LodgingOps.Domain.Enums;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class HomeFiguresTests
{
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);

    [Fact]
    public async Task Counts_the_tiles_the_way_the_browser_used_to()
    {
        await using var db = TestDbContextFactory.Create();
        var open = Seed.DisasterResponse(db, 1);
        var closed = Seed.DisasterResponse(db, 2, status: DisasterResponseStatus.Closed);
        var hotel = Seed.Hotel(db);
        var hiddenHotel = Seed.Hotel(db, "Gone");
        hiddenHotel.IsHidden = true;

        var active = Seed.Contract(db, open, hotel, 1, start: Today.AddDays(-1), end: Today.AddDays(1));
        var inactive = Seed.Contract(db, open, hotel, 2, start: Today.AddDays(10), end: Today.AddDays(12));
        Seed.Contract(db, closed, hotel, 3, start: Today.AddDays(-1), end: Today.AddDays(1)); // archived: in neither count

        var onActive = Seed.LodgingRequest(db, open, "S1", contract: active);
        onActive.StaffRoomsNeeded = 2;
        onActive.StaffAdaRoomsNeeded = 1;
        var onInactive = Seed.LodgingRequest(db, open, "S2", contract: inactive);
        onInactive.StaffRoomsNeeded = 4;
        var client = Seed.Client(db, open);
        client.CheckInDate = Today.AddDays(-2);
        var clientRequest = Seed.LodgingRequest(db, open, "C1", client: client, contract: active); // has a client: not a staff room
        clientRequest.StaffRoomsNeeded = 9;
        var hidden = Seed.LodgingRequest(db, open, "S3", contract: active);
        hidden.StaffRoomsNeeded = 7;
        hidden.IsHidden = true;
        await db.SaveChangesAsync();

        var figures = ValueOf(await new HomeController(db).GetFigures(default));

        Assert.Equal(1, figures.ActiveDisasterOperations);
        Assert.Equal(1, figures.ActiveContracts);
        Assert.Equal(1, figures.InactiveContracts);
        Assert.Equal(3, figures.ActiveStaffRooms);
        Assert.Equal(4, figures.InactiveStaffRooms);
        Assert.Equal(3, figures.NewLodgingRequests); // S1, S2, C1 are New; S3 is hidden
        Assert.Equal(1, figures.HousedClients);
        Assert.Equal(1, figures.Hotels);
    }

    [Fact]
    public async Task A_client_who_has_checked_out_is_not_housed()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr);
        client.CheckInDate = Today.AddDays(-3);
        client.CheckOutDate = Today.AddDays(-1);
        await db.SaveChangesAsync();

        Assert.Equal(0, ValueOf(await new HomeController(db).GetFigures(default)).HousedClients);
    }
}
