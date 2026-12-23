using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class HotelsControllerTests
{
    private sealed class FakeGeocoder(GeocodeResult? result) : IGeocodingService
    {
        public List<string> Queries { get; } = [];

        public Task<GeocodeResult?> GeocodeAsync(string addressLine1, string? city, string? stateCode, string? zipCode, CancellationToken ct)
        {
            Queries.Add(string.Join("|", addressLine1, city, stateCode, zipCode));
            return Task.FromResult(result);
        }
    }

    internal static UpsertHotelDto Dto(string name = "Seaside Inn", string? address = "1 Main St", string? city = "Tampa", string? notes = null) =>
        new(name, address, null, city, "FL", "33601", null, null, null, false, notes, 0, 0, 0, 0, null, null);

    [Fact]
    public async Task Create_geocodes_the_address()
    {
        await using var db = TestDbContextFactory.Create();
        var geocoder = new FakeGeocoder(new GeocodeResult(27.95m, -82.46m));

        var hotel = ValueOf(await new HotelsController(db, new TestCurrentUser(), geocoder).Create(Dto(), default));

        Assert.Equal(27.95m, hotel.Latitude);
        Assert.Equal(-82.46m, hotel.Longitude);
        Assert.Equal(["1 Main St|Tampa|FL|33601"], geocoder.Queries);
    }

    [Fact]
    public async Task Create_saves_the_default_conference_room_count()
    {
        await using var db = TestDbContextFactory.Create();

        var hotel = ValueOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null))
            .Create(Dto() with { DefaultConferenceRoomCount = 3 }, default));

        Assert.Equal(3, hotel.DefaultConferenceRoomCount);
    }

    [Fact]
    public async Task Create_still_saves_when_geocoding_fails()
    {
        await using var db = TestDbContextFactory.Create();

        var result = await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null)).Create(Dto(), default);

        Assert.Equal(201, StatusOf(result));
        Assert.Null(ValueOf(result).Latitude);
    }

    [Fact]
    public async Task Create_without_an_address_skips_geocoding()
    {
        await using var db = TestDbContextFactory.Create();
        var geocoder = new FakeGeocoder(new GeocodeResult(1, 1));

        await new HotelsController(db, new TestCurrentUser(), geocoder).Create(Dto(address: null), default);

        Assert.Empty(geocoder.Queries);
    }

    [Fact]
    public async Task Update_only_re_geocodes_when_the_address_changes()
    {
        await using var db = TestDbContextFactory.Create();
        var geocoder = new FakeGeocoder(new GeocodeResult(1, 1));
        var controller = new HotelsController(db, new TestCurrentUser(), geocoder);
        var hotel = ValueOf(await controller.Create(Dto(), default));

        await controller.Update(hotel.Id, Dto(notes: "Notes only"), default);
        Assert.Single(geocoder.Queries);

        await controller.Update(hotel.Id, Dto(city: "Orlando"), default);
        Assert.Equal(2, geocoder.Queries.Count);
    }

    [Fact]
    public async Task Saving_a_hotel_without_coordinates_retries_geocoding_even_if_the_address_is_unchanged()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = ValueOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null)).Create(Dto(), default));
        Assert.Null(hotel.Latitude);

        var updated = ValueOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(new GeocodeResult(27.95m, -82.46m)))
            .Update(hotel.Id, Dto(notes: "Notes only"), default));

        Assert.Equal(27.95m, updated.Latitude);
        Assert.Equal(-82.46m, updated.Longitude);
    }

    [Fact]
    public async Task A_failed_retry_keeps_existing_coordinates()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = ValueOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(new GeocodeResult(1, 2))).Create(Dto(), default));

        var updated = ValueOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null))
            .Update(hotel.Id, Dto(notes: "Notes only"), default));

        Assert.Equal(1, updated.Latitude);
    }

    [Fact]
    public async Task Name_is_required()
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null));

        Assert.Equal(400, StatusOf(await controller.Create(Dto(name: " "), default)));
    }

    [Fact]
    public async Task Viewers_cannot_change_hotels()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db);
        var controller = new HotelsController(db, new TestCurrentUser(AppRole.Viewer), new FakeGeocoder(null));

        await PolicyAssert.Forbids(AppRole.Viewer, typeof(HotelsController), nameof(HotelsController.Create));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(HotelsController), nameof(HotelsController.Update));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(HotelsController), nameof(HotelsController.Delete));
    }

    [Fact]
    public async Task Delete_hides_a_hotel_even_while_it_is_on_a_contract()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db);
        Seed.Contract(db, Seed.DisasterResponse(db), hotel);

        Assert.Equal(204, StatusOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null)).Delete(hotel.Id, default)));
        Assert.True(db.Hotels.Single().IsHidden);
    }

    [Fact]
    public async Task Delete_hides_an_unused_hotel()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db);

        Assert.Equal(204, StatusOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null)).Delete(hotel.Id, default)));
        Assert.True(db.Hotels.Single().IsHidden);
    }

    [Fact]
    public async Task Geocode_requires_a_query_and_returns_not_found_for_no_match()
    {
        await using var db = TestDbContextFactory.Create();

        Assert.Equal(400, StatusOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null)).Geocode(" ", default)));
        Assert.Equal(404, StatusOf(await new HotelsController(db, new TestCurrentUser(), new FakeGeocoder(null)).Geocode("Nowhere", default)));
    }

    [Fact]
    public async Task Geocode_maps_the_bounding_box_for_broad_matches()
    {
        await using var db = TestDbContextFactory.Create();
        var geocoder = new FakeGeocoder(new GeocodeResult(28m, -82m, "state", new GeocodeBoundingBox(24m, 31m, -87m, -80m)));

        var result = ValueOf(await new HotelsController(db, new TestCurrentUser(AppRole.Viewer), geocoder).Geocode("Florida", default));

        Assert.Equal(new GeocodeResultDto(28m, -82m, "state", 24m, 31m, -87m, -80m), result);
    }
}
