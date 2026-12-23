using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class ClientRoomHistoryTests
{
    private static UpsertClientDto Dto(int drId, string? room) =>
        new(drId, "Alex", "Smith", null, null, null, null, null, room, 1, 0, 0, null, null, null, null, false, 1, 1);

    [Fact]
    public async Task Records_the_initial_room_and_each_change_newest_first_and_ignores_other_fields()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = new ClientsController(db, new TestCurrentUser());

        var clientId = ValueOf(await controller.Create(Dto(dr.Id, "101"), default)).Id;
        await controller.Update(clientId, Dto(dr.Id, "101") with { Notes = "unrelated change" }, default); // not a room change
        await controller.Update(clientId, Dto(dr.Id, "205"), default);
        await controller.Update(clientId, Dto(dr.Id, null), default); // room cleared

        var history = ValueOf(await controller.GetRoomHistory(clientId, default));

        Assert.Equal(["Modified", "Modified", "Added"], history.Select(h => h.ChangeType));
        Assert.Equal([null, "205", "101"], history.Select(h => h.NewValue));
        Assert.Equal(["205", "101", null], history.Select(h => h.OldValue));
        Assert.All(history, h => Assert.Equal("unit-test", h.ChangedBy));
    }

    [Fact]
    public async Task Is_empty_for_a_client_that_never_had_a_room_and_404_for_an_unknown_client()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = new ClientsController(db, new TestCurrentUser());
        var clientId = ValueOf(await controller.Create(Dto(dr.Id, null), default)).Id;

        Assert.Empty(ValueOf(await controller.GetRoomHistory(clientId, default)));
        Assert.Equal(404, StatusOf(await controller.GetRoomHistory(999, default)));
    }
}
