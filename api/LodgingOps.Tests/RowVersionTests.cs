using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

/// <summary>
/// Clients, Hotels and Disaster Responses carry the same optimistic-concurrency token as Contracts and Lodging Requests: the edit
/// sends back the row version it read. The in-memory database does not generate row versions, so these cover the API contract
/// (a malformed token is refused, a missing one from an older browser still saves); the stale-token 409 is enforced by SQL Server.
/// </summary>
public class RowVersionTests
{
    [Fact]
    public async Task A_client_update_with_a_malformed_row_version_is_refused_and_a_missing_one_still_saves()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr);
        var controller = new ClientsController(db, new TestCurrentUser());

        Assert.Equal(400, StatusOf(await controller.Update(client.Id, ClientsControllerTests.Dto(dr.Id) with { RowVersion = "not base64!" }, default)));
        Assert.Equal(200, StatusOf(await controller.Update(client.Id, ClientsControllerTests.Dto(dr.Id), default)));
    }

    [Fact]
    public async Task A_hotel_update_with_a_malformed_row_version_is_refused_and_a_missing_one_still_saves()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db);
        var controller = new HotelsController(db, new TestCurrentUser(), new FakeGeocoderForRowVersion());

        Assert.Equal(400, StatusOf(await controller.Update(hotel.Id, HotelsControllerTests.Dto() with { RowVersion = "not base64!" }, default)));
        Assert.Equal(200, StatusOf(await controller.Update(hotel.Id, HotelsControllerTests.Dto(), default)));
    }

    [Fact]
    public async Task A_disaster_response_update_with_a_malformed_row_version_is_refused_and_a_missing_one_still_saves()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = new DisasterResponsesController(db, new TestCurrentUser(AppRole.Admin));

        Assert.Equal(400, StatusOf(await controller.Update(dr.Id, DisasterResponsesControllerTests.Dto(dr.DrNumber, dr.FiscalYear) with { RowVersion = "not base64!" }, default)));
        Assert.Equal(200, StatusOf(await controller.Update(dr.Id, DisasterResponsesControllerTests.Dto(dr.DrNumber, dr.FiscalYear), default)));
    }

    private sealed class FakeGeocoderForRowVersion : LodgingOps.Application.Abstractions.IGeocodingService
    {
        public Task<LodgingOps.Application.Abstractions.GeocodeResult?> GeocodeAsync(string addressLine1, string? city, string? stateCode, string? zipCode, CancellationToken ct) =>
            Task.FromResult<LodgingOps.Application.Abstractions.GeocodeResult?>(null);
    }
}
