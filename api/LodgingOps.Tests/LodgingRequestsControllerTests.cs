using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class LodgingRequestsControllerTests
{
    private static LodgingRequestsController Controller(ApplicationDbContext db, AppRole role = AppRole.FullAccess) =>
        new(db, new TestCurrentUser(role), new LodgingRequestService(db, new RequestIdGenerator(db)));

    private static CreateLodgingRequestDto CreateDto(int drId, int? clientId = null, string email = "a@b.org", int staffRooms = 0, int staffAda = 0) =>
        new(drId, clientId, email, new DateOnly(2026, 11, 1), null, null, 1, false, 3, null, staffRooms, staffAda);

    private static UpdateLodgingRequestDto UpdateDto(string status = LodgingRequestStatus.New,
        bool? isStaff = null, int? clientId = null, string? staffNumber = null, bool? includeOnReport = null) =>
        new("a@b.org", new DateOnly(2026, 11, 1), status, null, null, null, 0, 0, 0, 1, false, 1, 0, 0,
            ClientId: clientId, IsStaff: isStaff, StaffRequestNumber: staffNumber, IncludeOnReservationReport: includeOnReport);

    [Fact]
    public async Task Create_client_request_generates_a_client_request_id()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr, "Jones");

        var created = ValueOf(await Controller(db).Create(CreateDto(dr.Id, client.Id), default));

        Assert.Equal("123-26C-Jones-01", created.RequestId);
        Assert.Equal("Jones, Alex", created.ClientDisplayName);
    }

    [Fact]
    public async Task Requestor_name_is_trimmed_saved_and_only_changed_when_sent()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);

        var created = ValueOf(await Controller(db).Create(CreateDto(dr.Id, staffRooms: 1) with { RequestorName = " Pat Outside " }, default));
        Assert.Equal("Pat Outside", created.RequestorName);

        Assert.Equal("Pat Outside", ValueOf(await Controller(db).Update(created.Id, UpdateDto(), default)).RequestorName);
        Assert.Equal("Sam", ValueOf(await Controller(db).Update(created.Id, UpdateDto() with { RequestorName = "Sam" }, default)).RequestorName);
        Assert.Null(ValueOf(await Controller(db).Update(created.Id, UpdateDto() with { RequestorName = " " }, default)).RequestorName);
    }

    [Fact]
    public async Task Requestor_email_is_required_and_the_name_is_limited()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var created = ValueOf(await Controller(db).Create(CreateDto(dr.Id, staffRooms: 1), default));
        var longName = new string('x', 256);

        Assert.Equal("Requestor Email is required.", MessageOf(await Controller(db).Update(created.Id, UpdateDto() with { RequestorEmail = " " }, default)));
        Assert.Equal("Requestor cannot exceed 255 characters.", MessageOf(await Controller(db).Update(created.Id, UpdateDto() with { RequestorName = longName }, default)));
        Assert.Equal("Requestor cannot exceed 255 characters.", MessageOf(await Controller(db).Create(CreateDto(dr.Id, staffRooms: 1) with { RequestorName = longName }, default)));
    }

    [Fact]
    public async Task Create_staff_request_generates_a_staff_request_id()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);

        var created = ValueOf(await Controller(db).Create(CreateDto(dr.Id, staffRooms: 2), default));

        Assert.Equal("123-26-0001", created.RequestId);
        Assert.Null(created.ClientId);
    }

    [Fact]
    public async Task Create_uses_a_user_supplied_request_id_and_rejects_duplicates()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var dto = CreateDto(dr.Id, staffRooms: 1) with { RequestId = " CUSTOM-1 " };

        Assert.Equal("CUSTOM-1", ValueOf(await Controller(db).Create(dto, default)).RequestId);
        Assert.Equal("That Request ID is already in use. Use Generate Id or edit it to a unique value.", MessageOf(await Controller(db).Create(dto, default)));
        Assert.Equal("Request ID cannot exceed 50 characters.", MessageOf(await Controller(db).Create(dto with { RequestId = new string('x', 51) }, default)));
    }

    [Fact]
    public async Task Create_applies_status_type_rooms_and_report_flag_from_the_screen()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var dto = CreateDto(dr.Id, staffRooms: 1) with { Status = LodgingRequestStatus.InProgress, ActionType = LodgingRequestActionType.Modification, NumberOfRooms = 4 };

        var created = ValueOf(await Controller(db).Create(dto, default));
        Assert.Equal(LodgingRequestStatus.InProgress, created.Status);
        Assert.Equal(LodgingRequestActionType.Modification, created.ActionType);
        Assert.Equal(4, created.NumberOfRooms);
        Assert.False(created.IncludeOnReservationReport);

        var overridden = ValueOf(await Controller(db).Create(dto with { IncludeOnReservationReport = true }, default));
        Assert.True(overridden.IncludeOnReservationReport);
        Assert.True(ValueOf(await Controller(db).Create(CreateDto(dr.Id, staffRooms: 1), default)).IncludeOnReservationReport);
    }

    [Fact]
    public async Task Admin_added_statuses_and_request_types_can_be_used_but_unknown_codes_are_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        db.LookupValues.Add(new LookupValue { Category = LookupCategory.LodgingRequestStatus, Code = "Waitlisted", Name = "Waitlisted", SortOrder = 60 });
        await db.SaveChangesAsync();
        var dto = CreateDto(dr.Id, staffRooms: 1);

        var created = ValueOf(await Controller(db).Create(dto with { Status = "Waitlisted" }, default));
        Assert.Equal("Waitlisted", created.Status);

        Assert.Equal(400, StatusOf(await Controller(db).Create(dto with { Status = "Nope" }, default)));
        Assert.Equal(400, StatusOf(await Controller(db).Create(dto with { ActionType = "Nope" }, default)));
        Assert.Equal(400, StatusOf(await Controller(db).Update(created.Id, UpdateDto(status: "Nope"), default)));
    }

    [Fact]
    public async Task Update_lets_the_request_id_be_edited_but_keeps_it_unique()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var request = Seed.LodgingRequest(db, dr, "123-26-0001");
        Seed.LodgingRequest(db, dr, "123-26-0002");

        Assert.Equal("MY-ID", ValueOf(await Controller(db).Update(request.Id, UpdateDto() with { RequestId = " MY-ID " }, default)).RequestId);
        Assert.Equal("MY-ID", ValueOf(await Controller(db).Update(request.Id, UpdateDto(), default)).RequestId);
        Assert.Equal("MY-ID", ValueOf(await Controller(db).Update(request.Id, UpdateDto() with { RequestId = "MY-ID" }, default)).RequestId);
        Assert.Equal("That Request ID is already in use. Edit it to a unique value.", MessageOf(await Controller(db).Update(request.Id, UpdateDto() with { RequestId = "123-26-0002" }, default)));
        Assert.Equal("Request ID cannot exceed 50 characters.", MessageOf(await Controller(db).Update(request.Id, UpdateDto() with { RequestId = new string('x', 51) }, default)));
    }

    [Fact]
    public async Task Preview_request_id_returns_the_next_staff_or_client_id()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr, "Jones");
        var controller = Controller(db);

        Assert.Equal("123-26-0001", ValueOf(await controller.PreviewRequestId(dr.Id, null, default)).RequestId);
        Assert.Equal("123-26C-Jones-01", ValueOf(await controller.PreviewRequestId(dr.Id, client.Id, default)).RequestId);
        Assert.Equal(404, StatusOf(await controller.PreviewRequestId(9999, null, default)));
        Assert.Equal(404, StatusOf(await controller.PreviewRequestId(dr.Id, 9999, default)));
    }

    [Fact]
    public async Task Create_validates_email_and_staff_room_needs()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);

        Assert.Equal("Requestor Email is required.", MessageOf(await Controller(db).Create(CreateDto(dr.Id, email: " ", staffRooms: 1), default)));
        Assert.Equal("A Staff request needs at least one regular or ADA room.", MessageOf(await Controller(db).Create(CreateDto(dr.Id), default)));
        Assert.Equal(201, StatusOf(await Controller(db).Create(CreateDto(dr.Id, staffAda: 1), default)));
    }

    [Fact]
    public async Task Create_against_a_closed_disaster_response_is_a_bad_request()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, status: DisasterResponseStatus.Closed);

        var result = await Controller(db).Create(CreateDto(dr.Id, staffRooms: 1), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Contains("closed Disaster Response", MessageOf(result));
    }

    [Fact]
    public async Task Viewers_cannot_change_lodging_requests()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var request = Seed.LodgingRequest(db, dr, "123-26-0001");
        var controller = Controller(db, AppRole.Viewer);

        await PolicyAssert.Forbids(AppRole.Viewer, typeof(LodgingRequestsController), nameof(LodgingRequestsController.Create));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(LodgingRequestsController), nameof(LodgingRequestsController.Update));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(LodgingRequestsController), nameof(LodgingRequestsController.Delete));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(LodgingRequestsController), nameof(LodgingRequestsController.CreateCancellationOrExtension));
    }

    [Theory]
    [InlineData(LodgingRequestStatus.New, true)]
    [InlineData(LodgingRequestStatus.InProgress, false)]
    [InlineData(LodgingRequestStatus.Completed, false)]
    public async Task Update_derives_include_on_reservation_report_from_status(string status, bool expected)
    {
        await using var db = TestDbContextFactory.Create();
        var request = Seed.LodgingRequest(db, Seed.DisasterResponse(db), "123-26-0001");

        var updated = ValueOf(await Controller(db).Update(request.Id, UpdateDto(status), default));

        Assert.Equal(expected, updated.IncludeOnReservationReport);
    }

    [Fact]
    public async Task Update_switches_between_client_and_staff_requests()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr);
        var request = Seed.LodgingRequest(db, dr, "123-26C-Smith-01", client);

        var staff = ValueOf(await Controller(db).Update(request.Id, UpdateDto(isStaff: true, staffNumber: "S-7"), default));
        Assert.Null(staff.ClientId);
        Assert.Equal("S-7", staff.StaffRequestNumber);

        var backToClient = ValueOf(await Controller(db).Update(request.Id, UpdateDto(isStaff: false, clientId: client.Id), default));
        Assert.Equal(client.Id, backToClient.ClientId);
        Assert.Null(backToClient.StaffRequestNumber);
    }

    [Fact]
    public async Task Delete_hides_requests_on_a_contract_or_tied_to_a_client()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var onContract = Seed.LodgingRequest(db, dr, "123-26-0001", contract: Seed.Contract(db, dr, Seed.Hotel(db)));
        var forClient = Seed.LodgingRequest(db, dr, "123-26C-Smith-01", Seed.Client(db, dr));

        Assert.Equal(204, StatusOf(await Controller(db).Delete(onContract.Id, default)));
        Assert.Equal(204, StatusOf(await Controller(db).Delete(forClient.Id, default)));
    }

    [Fact]
    public async Task Update_rejects_assigning_more_rooms_than_are_still_free_on_the_contract()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), singleRooms: 3);
        var other = Seed.LodgingRequest(db, dr, "123-26-0001", contract: contract);
        other.NumberSingleRoomsAssigned = 2; // another request already holds 2 of the 3 singles
        var mine = Seed.LodgingRequest(db, dr, "123-26-0002", contract: contract);
        await db.SaveChangesAsync();

        var update = UpdateDto() with { ContractId = contract.Id, NumberSingleRoomsAssigned = 2 };
        Assert.Equal(400, StatusOf(await Controller(db).Update(mine.Id, update, default)));
        Assert.Equal("Only 1 Single room(s) are still available on this Contract.", MessageOf(await Controller(db).Update(mine.Id, update, default)));

        // Exactly what is still free is accepted and saved.
        var saved = ValueOf(await Controller(db).Update(mine.Id, update with { NumberSingleRoomsAssigned = 1 }, default));
        Assert.Equal(1, saved.NumberSingleRoomsAssigned);
    }

    [Fact]
    public async Task Update_checks_each_room_type_against_its_own_contract_count()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), singleRooms: 3, doubleRooms: 1);
        contract.AdaRoomCount = 2;
        var other = Seed.LodgingRequest(db, dr, "123-26-0001", contract: contract);
        other.NumberAdaRoomsAssigned = 1;
        var mine = Seed.LodgingRequest(db, dr, "123-26-0002", contract: contract);
        await db.SaveChangesAsync();

        Assert.Equal("Only 1 ADA room(s) are still available on this Contract.",
            MessageOf(await Controller(db).Update(mine.Id, UpdateDto() with { ContractId = contract.Id, NumberAdaRoomsAssigned = 2 }, default)));
        Assert.Equal("Only 1 Double room(s) are still available on this Contract.",
            MessageOf(await Controller(db).Update(mine.Id, UpdateDto() with { ContractId = contract.Id, NumberDoubleRoomsAssigned = 2 }, default)));
        Assert.Equal("Only 0 Conference room(s) are still available on this Contract.",
            MessageOf(await Controller(db).Update(mine.Id, UpdateDto() with { ContractId = contract.Id, NumberConferenceRoomsAssigned = 1 }, default)));
    }

    [Fact]
    public async Task Update_does_not_count_the_request_being_edited_against_itself()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), singleRooms: 3);
        var mine = Seed.LodgingRequest(db, dr, "123-26-0001", contract: contract);
        mine.NumberSingleRoomsAssigned = 2;
        await db.SaveChangesAsync();

        // Re-saving the full 3 is fine: nothing else on the contract uses singles.
        var saved = ValueOf(await Controller(db).Update(mine.Id, UpdateDto() with { ContractId = contract.Id, NumberSingleRoomsAssigned = 3 }, default));
        Assert.Equal(3, saved.NumberSingleRoomsAssigned);
    }

    [Fact]
    public async Task Delete_hides_a_staff_request_and_it_stays_out_of_the_list()
    {
        await using var db = TestDbContextFactory.Create();
        var request = Seed.LodgingRequest(db, Seed.DisasterResponse(db), "123-26-0001");

        Assert.Equal(204, StatusOf(await Controller(db).Delete(request.Id, default)));
        Assert.True(db.LodgingRequests.Single().IsHidden);
        Assert.Empty(Results.ValueOf(await Controller(db).GetAll(null, null, default)));
    }

    [Fact]
    public async Task GetAll_filters_by_disaster_response_and_status_newest_first()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, 1);
        var other = Seed.DisasterResponse(db, 2);
        Seed.LodgingRequest(db, dr, "1-26-0001", requestDate: new DateOnly(2026, 11, 1));
        Seed.LodgingRequest(db, dr, "1-26-0002", requestDate: new DateOnly(2026, 11, 3));
        Seed.LodgingRequest(db, other, "2-26-0001");
        var cancelled = Seed.LodgingRequest(db, dr, "1-26-0003");
        cancelled.Status = LodgingRequestStatus.Cancelled;
        await db.SaveChangesAsync();

        var requests = ValueOf(await Controller(db, AppRole.Viewer).GetAll(dr.Id, LodgingRequestStatus.New, default));

        Assert.Equal(["1-26-0002", "1-26-0001"], requests.Select(r => r.RequestId));
    }

    [Fact]
    public async Task Conference_rooms_cannot_be_cancelled_on_a_client_request()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr, "Jones");
        var created = ValueOf(await Controller(db).Create(CreateDto(dr.Id, client.Id), default));

        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => new LodgingRequestService(db, new RequestIdGenerator(db)).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(created.Id, LodgingRequestActionType.Cancellation, null, null, 0, 0, "", ConferenceRoomsToCancel: 1), default));

        Assert.Equal("Conference rooms can only be cancelled on staff requests.", error.Message);
    }

    [Fact]
    public async Task A_New_request_needs_more_than_zero_rooms_on_create_and_update()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var client = Seed.Client(db, dr, "Jones");
        const string message = "Number of rooms must be greater than 0 for a New lodging request.";

        Assert.Equal(message, MessageOf(await Controller(db).Create(CreateDto(dr.Id, client.Id) with { NumberOfRooms = 0 }, default)));
        var created = ValueOf(await Controller(db).Create(CreateDto(dr.Id, client.Id) with { NumberOfRooms = 2 }, default));

        Assert.Equal(message, MessageOf(await Controller(db).Update(created.Id, UpdateDto(clientId: client.Id) with { NumberOfRooms = 0 }, default)));
        Assert.Equal(message, MessageOf(await Controller(db).Create(CreateDto(dr.Id, staffRooms: 1) with { NumberOfRooms = 0 }, default)));
        // Other request types are not held to the rule.
        Assert.Equal(0, ValueOf(await Controller(db).Update(created.Id, UpdateDto(clientId: client.Id) with { NumberOfRooms = 0, ActionType = LodgingRequestActionType.CheckIn }, default)).NumberOfRooms);
    }

    [Fact]
    public async Task Staff_conference_rooms_needed_are_saved_only_changed_when_sent_and_not_negative()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var dto = CreateDto(dr.Id, staffRooms: 1);

        Assert.Equal("Conference rooms needed cannot be negative.",
            MessageOf(await Controller(db).Create(dto with { StaffConferenceRoomsNeeded = -1 }, default)));
        var created = ValueOf(await Controller(db).Create(dto with { StaffConferenceRoomsNeeded = 2 }, default));
        Assert.Equal(2, created.StaffConferenceRoomsNeeded);

        Assert.Equal(2, ValueOf(await Controller(db).Update(created.Id, UpdateDto(), default)).StaffConferenceRoomsNeeded);
        Assert.Equal(3, ValueOf(await Controller(db).Update(created.Id, UpdateDto() with { StaffConferenceRoomsNeeded = 3 }, default)).StaffConferenceRoomsNeeded);
        Assert.Equal("Conference rooms needed cannot be negative.",
            MessageOf(await Controller(db).Update(created.Id, UpdateDto() with { StaffConferenceRoomsNeeded = -1 }, default)));
    }
}

public class LodgingRequestServiceCancellationTests
{
    private static async Task<(ApplicationDbContext db, LodgingRequest request, Contract contract)> ExecutedContractRequest()
    {
        var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), contractId: 7, singleRooms: 2, status: ContractStatus.Executed);
        var request = Seed.LodgingRequest(db, dr, "123-26C-Smith-01", Seed.Client(db, dr), contract);
        request.NumberOfRooms = 2;
        await db.SaveChangesAsync();
        return (db, request, contract);
    }

    private static LodgingRequestService Service(ApplicationDbContext db) => new(db, new RequestIdGenerator(db));

    [Theory]
    [InlineData("646-0022", "646-27-0022")]
    [InlineData("22", "646-27-0001")]
    [InlineData(null, "646-27-0001")]
    public async Task Staff_request_id_ends_with_the_last_four_of_the_vcn_number(string? vcn, string expected)
    {
        var (db, _, _) = await ExecutedContractRequest();
        await using var _db = db;

        Assert.Equal(expected, await new RequestIdGenerator(db).GenerateStaffRequestIdAsync(1, "646-27", default, vcn));
    }

    [Fact]
    public async Task Cancellation_leaves_the_original_status_and_creates_a_new_request_plus_draft_contract_version()
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;

        var originalStatus = request.Status;
        var (newRequest, amendment) = await Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Cancellation, null, null, 2, 0, ""), default);

        Assert.Equal(originalStatus, db.LodgingRequests.Single(l => l.Id == request.Id).Status);
        Assert.Equal("123-26C-Smith-01-A1", newRequest.RequestId);
        Assert.Equal(LodgingRequestStatus.New, newRequest.Status);
        Assert.True(newRequest.IncludeOnReservationReport);
        Assert.Equal(2, newRequest.NumberOfRooms);
        Assert.NotNull(amendment);
        Assert.Equal(1, amendment!.Version);
        Assert.Equal(ContractStatus.Draft, amendment.Status);
        Assert.Equal("Cancellation; 2 room(s) cancelled", amendment.ChangeDescription);
    }

    [Fact]
    public async Task Preview_saves_nothing_and_the_edits_are_what_gets_saved()
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;
        var requests = db.LodgingRequests.Count();
        var contracts = db.Contracts.Count();
        var dto = new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Cancellation, null, null, 2, 0, "");

        var (draft, _) = await Service(db).CreateCancellationOrExtensionAsync(dto, default, preview: true);

        Assert.Equal(requests, db.LodgingRequests.Count());
        Assert.Equal(contracts, db.Contracts.Count());

        var edits = new AmendmentEditsDto(draft.RequestId, "who@example.org", null, draft.RequestDate, 0, draft.Status, "edited", 1, 0, 0, 0, null);
        var (saved, _) = await Service(db).CreateCancellationOrExtensionAsync(dto with { Edits = edits }, default);

        Assert.Equal(1, saved.NumberOfRooms);
        Assert.Equal("edited", saved.Notes);
        Assert.Equal(requests + 1, db.LodgingRequests.Count());
    }

    [Fact]
    public async Task Extension_is_completed_immediately_and_kept_off_the_reservation_report()
    {
        var (db, request, contract) = await ExecutedContractRequest();
        await using var _db = db;

        var (newRequest, amendment) = await Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Extension, null, contract.EndDate.AddDays(4), 0, 0, null), default);

        Assert.Equal(LodgingRequestStatus.Completed, newRequest.Status);
        Assert.False(newRequest.IncludeOnReservationReport);
        Assert.Equal(contract.EndDate.AddDays(4), amendment!.EndDate);
        Assert.Equal("Extension", amendment.ChangeDescription);
        Assert.Null(newRequest.Notes);
    }

    [Fact]
    public async Task An_earlier_check_out_date_does_not_shorten_the_contract()
    {
        var (db, request, contract) = await ExecutedContractRequest();
        await using var _db = db;

        var (_, amendment) = await Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Extension, null, contract.EndDate.AddDays(-1), 0, 0, null), default);

        Assert.Equal(contract.EndDate, amendment!.EndDate);
    }

    [Fact]
    public async Task Client_cancellation_may_exceed_the_rooms_on_the_original_request()
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;

        var (newRequest, _) = await Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Cancellation, null, null, 3, 0, ""), default);

        Assert.Equal(3, newRequest.NumberOfRooms);
    }

    [Fact]
    public async Task Client_requests_cannot_cancel_ada_rooms()
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;

        await Assert.ThrowsAsync<InvalidOperationException>(() => Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Cancellation, null, null, 0, 1, ""), default));
    }

    [Fact]
    public async Task Staff_cancellation_counts_rooms_and_leaves_the_beds_empty()
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;
        request.StaffRequestNumber = "S-1";
        request.StaffRoomsNeeded = 2;
        request.StaffAdaRoomsNeeded = 1;
        await db.SaveChangesAsync();

        request.NumberOfRooms = 2;
        await db.SaveChangesAsync();

        var (newRequest, _) = await Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Cancellation, null, null, 2, 0, "Cancel conference room"), default);

        Assert.Equal("S-1", newRequest.StaffRequestNumber);
        Assert.Equal(2, newRequest.NumberOfRooms);
        Assert.Equal(0, newRequest.StaffRoomsNeeded);
        Assert.Equal(0, newRequest.StaffAdaRoomsNeeded);
        Assert.Equal("Cancel conference room", newRequest.Notes);
    }

    [Theory]
    [InlineData(LodgingRequestActionType.Cancellation)]
    [InlineData(LodgingRequestActionType.Extension)]
    public async Task Staff_conference_rooms_can_be_cancelled_but_not_a_negative_number(string actionType)
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;
        request.ClientId = null;
        request.Client = null;
        request.StaffRequestNumber = null; // the VCN number is optional on a staff request
        request.StaffConferenceRoomsNeeded = 2;
        await db.SaveChangesAsync();

        await Assert.ThrowsAsync<InvalidOperationException>(() => Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, actionType, null, null, 0, 0, "", ConferenceRoomsToCancel: -1), default));

        var (newRequest, amendment) = await Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, actionType, null, null, 0, 0, "", ConferenceRoomsToCancel: 2), default);

        Assert.Equal(2, newRequest.StaffConferenceRoomsNeeded);
        Assert.Equal($"{actionType}; 2 conference room(s) cancelled", amendment!.ChangeDescription);
    }

    [Fact]
    public async Task A_request_can_be_amended_repeatedly()
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;
        request.StaffRequestNumber = "S-1";
        request.StaffRoomsNeeded = 3;
        request.NumberOfRooms = 3;
        await db.SaveChangesAsync();
        CreateCancellationOrExtensionDto Cancel(int id, int rooms) =>
            new(id, LodgingRequestActionType.Cancellation, null, null, rooms, 0, "change");

        var statusBefore = request.Status;
        var (first, firstContract) = await Service(db).CreateCancellationOrExtensionAsync(Cancel(request.Id, 1), default);
        Assert.Equal(statusBefore, request.Status);

        // Amending the amendment works on the original.
        var (second, _) = await Service(db).CreateCancellationOrExtensionAsync(Cancel(first.Id, 2), default);

        Assert.StartsWith(request.RequestId + "-A", second.RequestId);
        Assert.NotEqual(first.RequestId, second.RequestId);
        Assert.NotNull(firstContract);
        Assert.Equal(statusBefore, request.Status);
        // With no rooms left the request can still be cancelled or extended.
        var (afterAll, _) = await Service(db).CreateCancellationOrExtensionAsync(Cancel(request.Id, 0), default);
        Assert.StartsWith(request.RequestId + "-A", afterAll.RequestId);
    }

    [Fact]
    public async Task Each_extension_must_end_after_the_one_before_it()
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;
        request.RequestDate = new DateOnly(2026, 11, 1);
        request.LengthOfStayDays = 10;
        await db.SaveChangesAsync();
        CreateCancellationOrExtensionDto Extend(DateOnly? newEnd) =>
            new(request.Id, LodgingRequestActionType.Extension, null, newEnd, 0, 0, "more nights", EffectiveDate: new DateOnly(2026, 11, 11));

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Service(db).CreateCancellationOrExtensionAsync(Extend(new DateOnly(2026, 11, 11)), default));

        var (first, _) = await Service(db).CreateCancellationOrExtensionAsync(Extend(new DateOnly(2026, 11, 21)), default);
        Assert.Equal(10, first.LengthOfStayDays);

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Service(db).CreateCancellationOrExtensionAsync(Extend(new DateOnly(2026, 11, 20)), default));

        var (second, _) = await Service(db).CreateCancellationOrExtensionAsync(Extend(null), default);
        Assert.Equal(10, second.LengthOfStayDays);
    }

    [Theory]
    [InlineData(LodgingRequestActionType.New)]
    [InlineData(LodgingRequestActionType.CheckIn)]
    public async Task Only_cancellations_and_extensions_are_accepted(string actionType)
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;

        await Assert.ThrowsAsync<InvalidOperationException>(() => Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, actionType, null, null, 0, 0, ""), default));
    }

    [Fact]
    public async Task A_draft_contract_gets_no_new_version()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), status: ContractStatus.Draft);
        var request = Seed.LodgingRequest(db, dr, "123-26-0001", contract: contract);

        var (newRequest, amendment) = await Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Cancellation, null, null, 1, 0, "Fewer staff"), default);

        Assert.Null(amendment);
        Assert.Equal("123-26-0001-A1", newRequest.RequestId);
        Assert.Single(db.Contracts);
        Assert.Equal("Fewer staff", newRequest.Notes);
    }

    [Fact]
    public async Task Effective_date_is_included_in_the_generated_change_description()
    {
        var (db, request, _) = await ExecutedContractRequest();
        await using var _db = db;

        var (newRequest, amendment) = await Service(db).CreateCancellationOrExtensionAsync(
            new CreateCancellationOrExtensionDto(request.Id, LodgingRequestActionType.Cancellation, null, null, 1, 0,
                "Cancel conference room", new DateOnly(2026, 11, 20)), default);

        Assert.Equal("Cancellation effective 2026-11-20; 1 room(s) cancelled", amendment!.ChangeDescription);
        Assert.Equal("Cancel conference room", newRequest.Notes);
    }
}
