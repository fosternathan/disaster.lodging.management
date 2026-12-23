using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Tests;

public class DatabaseSeederTests
{
    [Fact]
    public async Task Seeded_requests_never_have_a_negative_assigned_room_count()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        Assert.DoesNotContain(db.LodgingRequests,
            l => l.NumberSingleRoomsAssigned < 0 || l.NumberDoubleRoomsAssigned < 0 || l.NumberAdaRoomsAssigned < 0 || l.NumberConferenceRoomsAssigned < 0);
    }

    [Fact]
    public async Task ZeroNegativeAssignedRooms_resets_only_the_negative_counts()
    {
        await using var db = TestDbContextFactory.Create();
        await DatabaseSeeder.SeedAsync(db);
        var requests = await db.LodgingRequests.Take(2).ToListAsync();
        requests[0].NumberSingleRoomsAssigned = -1;
        requests[0].NumberDoubleRoomsAssigned = 2;
        requests[1].NumberAdaRoomsAssigned = -3;
        await db.SaveChangesAsync();

        var corrected = await DatabaseSeeder.ZeroNegativeAssignedRoomsAsync(db);

        Assert.Equal(2, corrected);
        Assert.Equal(0, requests[0].NumberSingleRoomsAssigned);
        Assert.Equal(2, requests[0].NumberDoubleRoomsAssigned);
        Assert.Equal(0, requests[1].NumberAdaRoomsAssigned);
        Assert.Equal(0, await DatabaseSeeder.ZeroNegativeAssignedRoomsAsync(db));
    }

    [Fact]
    public async Task Seeds_a_client_who_moved_hotels_with_a_contract_at_each_hotel()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var requests = await db.LodgingRequests
            .Include(r => r.Hotel).Include(r => r.Contract)
            .Where(r => r.Client!.LastName == "Lee").OrderBy(r => r.RequestDate).ToListAsync();
        Assert.Equal(["Lakeside Suites", "Test Inn"], requests.Select(r => r.Hotel!.Name));
        Assert.All(requests, r => Assert.NotNull(r.Contract));
        Assert.Equal(requests.Select(r => r.Hotel!.Id), requests.Select(r => r.Contract!.HotelId));
    }

    [Fact]
    public async Task Seeds_an_executed_staff_contract_with_a_staff_request_whose_id_and_VCN_follow_the_staff_formats()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var contract = await db.Contracts.Include(c => c.Hotel).Include(c => c.LodgingRequests).SingleAsync(c => c.ContractId == 7);
        Assert.Equal(ReservationType.Staff, contract.ReservationType);
        Assert.Equal(ContractStatus.Executed, contract.Status);
        Assert.Equal("Mountain View Lodge", contract.Hotel!.Name);

        // Staff request: no client, and an id generated the way RequestIdGenerator does ("<DR number>-<NNNN>").
        var request = Assert.Single(contract.LodgingRequests);
        Assert.Null(request.ClientId);
        Assert.Equal("123-26-0002", request.RequestId);
        Assert.Equal(contract.HotelId, request.HotelId);

        // The VCN is "<DR #>-<NNNN>", with the same sequence as the request id, and shows beside it on the report.
        Assert.Equal("123-0002", request.StaffRequestNumber);
    }

    [Fact]
    public async Task Seeds_the_wildfire_staff_contract_with_staff_request_456_26_0001_and_keeps_the_client_request_on_a_client_contract()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var staffContract = await db.Contracts.Include(c => c.LodgingRequests).SingleAsync(c => c.ContractId == 3);
        Assert.Equal(ReservationType.Staff, staffContract.ReservationType);
        var staff = Assert.Single(staffContract.LodgingRequests);
        Assert.Equal("456-26-0001", staff.RequestId);
        Assert.Equal("456-0001", staff.StaffRequestNumber);
        Assert.Null(staff.ClientId);

        // Carlos Vega's client request lives on a client contract, not the staff one.
        var vega = await db.LodgingRequests.Include(l => l.Contract).SingleAsync(l => l.RequestId == "456-26C-Vega-01");
        Assert.Equal(ReservationType.Client, vega.Contract!.ReservationType);

        // The unattached staff request follows on in sequence.
        var pending = await db.LodgingRequests.SingleAsync(l => l.RequestId == "456-26-0002");
        Assert.Equal("456-0002", pending.StaffRequestNumber);
        Assert.Null(pending.ContractId);
    }

    [Fact]
    public async Task Test_data_includes_staff_contracts_that_hold_only_staff_lodging_requests()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var staffContracts = await db.Contracts.Include(c => c.LodgingRequests)
            .Where(c => c.ReservationType == ReservationType.Staff).ToListAsync();

        // More than one, each with at least one staff request attached, and never a client request (a staff request has no client).
        Assert.True(staffContracts.Count >= 2);
        Assert.All(staffContracts, c =>
        {
            Assert.NotEmpty(c.LodgingRequests);
            Assert.All(c.LodgingRequests, r =>
            {
                Assert.Null(r.ClientId);
                Assert.False(string.IsNullOrWhiteSpace(r.StaffRequestNumber));
            });
        });

        // Client contracts, in turn, carry the client requests.
        var clientRequests = await db.LodgingRequests.Include(l => l.Contract).Where(l => l.ClientId != null && l.ContractId != null).ToListAsync();
        Assert.NotEmpty(clientRequests);
        Assert.All(clientRequests, r => Assert.NotEqual(ReservationType.Staff, r.Contract!.ReservationType));
    }

    [Fact]
    public async Task Seeded_staff_requests_use_ids_the_generator_would_have_produced()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        var staff = await db.LodgingRequests.Include(l => l.DisasterResponse).Where(l => l.ClientId == null).ToListAsync();
        Assert.NotEmpty(staff);
        foreach (var request in staff)
        {
            var dro = request.DisasterResponse!.DroNumber;                       // e.g. "123-26"
            Assert.Matches($"^{System.Text.RegularExpressions.Regex.Escape(dro)}-\\d{{4}}$", request.RequestId);
            var vcn = $"{dro.Split('-')[0]}-{request.RequestId[^4..]}";    // "123-0002"
            Assert.Equal(vcn, request.StaffRequestNumber);
        }

        // The next staff id the app would hand out for the Hurricane DR carries on from the seeded ones.
        var hurricane = await db.DisasterResponses.SingleAsync(d => d.DrNumber == 123);
        Assert.Equal("123-26-0003", await new RequestIdGenerator(db).GenerateStaffRequestIdAsync(hurricane.Id, hurricane.DroNumber, default));
    }

    [Fact]
    public async Task Test_data_includes_every_lookup_including_the_states_and_territories()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        Assert.Equal(LookupDefaults.All.Count, await db.LookupValues.CountAsync());
        Assert.Equal(56, await db.LookupValues.CountAsync(l => l.Category == LookupCategory.State));
    }

    [Fact]
    public async Task Sample_hotels_are_geocoded_without_calling_a_geocoding_service()
    {
        await using var db = TestDbContextFactory.Create();

        await DatabaseSeeder.SeedAsync(db);

        Assert.All(await db.Hotels.ToListAsync(), h =>
        {
            Assert.NotNull(h.Latitude);
            Assert.NotNull(h.Longitude);
        });
    }
}
