using LodgingOps.Domain.Entities;
using System.Text;
using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class ContractsControllerTests
{
    private sealed class FakeStorage : IDocumentStorageService
    {
        public List<string> Saved { get; } = [];
        public List<string> Deleted { get; } = [];

        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct)
        {
            var path = $"{contractId}/{fileName}";
            Saved.Add(path);
            return Task.FromResult(path);
        }

        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream([1, 2, 3]));
        public Task DeleteAsync(string storagePath, CancellationToken ct) { Deleted.Add(storagePath); return Task.CompletedTask; }
    }

    private static ContractsController Controller(ApplicationDbContext db, AppRole role = AppRole.FullAccess, FakeStorage? storage = null) =>
        ContractsControllerFactory.Create(db, new TestCurrentUser(role), storage ?? new FakeStorage());

    private static UpsertContractDto Dto(int drId, int hotelId, int singles = 2, decimal singleRate = 100m, int doubles = 0, decimal doubleRate = 0m,
        DateOnly? start = null, DateOnly? end = null) =>
        new(drId, hotelId, ReservationType.Client, start ?? new DateOnly(2026, 11, 1), end ?? new DateOnly(2026, 11, 5),
            singles, doubles, 0, 0, singleRate, doubleRate, 0, 0, CancellationPolicy.Hours24, PaymentMethod.DirectBill,
            null, null, 0, 0, 0, false, 0, null);

    [Fact]
    public async Task Create_assigns_the_next_contract_id_starting_at_version_zero()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        Seed.Contract(db, dr, hotel, contractId: 41);

        var created = ValueOf(await Controller(db).Create(Dto(dr.Id, hotel.Id), default));

        Assert.Equal(42, created.ContractId);
        Assert.Equal(0, created.Version);
        Assert.Equal("Test Hotel", created.HotelName);
    }

    [Fact]
    public async Task Admin_added_lookup_values_can_be_used_but_unknown_codes_are_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        db.LookupValues.Add(new LookupValue { Category = LookupCategory.PaymentMethod, Code = "Cheque", Name = "Cheque", SortOrder = 30 });
        await db.SaveChangesAsync();

        var created = ValueOf(await Controller(db).Create(Dto(dr.Id, hotel.Id) with { PaymentMethod = "Cheque" }, default));
        Assert.Equal("Cheque", created.PaymentMethod);

        Assert.Equal(400, StatusOf(await Controller(db).Create(Dto(dr.Id, hotel.Id) with { PaymentMethod = "Bitcoin" }, default)));
        Assert.Equal(400, StatusOf(await Controller(db).Create(Dto(dr.Id, hotel.Id) with { ReservationType = "" }, default)));
    }

    public static TheoryData<int, decimal, int, decimal, int, string> InvalidContracts => new()
    {
        { 0, 0m, 0, 0m, 0, "At least one room type must have a count greater than zero." },
        { 2, 0m, 0, 0m, 0, "Single Room Rate is required when Single Room Count is greater than zero." },
        { 0, 0m, 1, 0m, 0, "Double Room Rate is required when Double Room Count is greater than zero." },
        { 2, 100m, 0, 0m, -1, "End date cannot be before start date." },
    };

    [Theory]
    [MemberData(nameof(InvalidContracts))]
    public async Task Create_validates_room_counts_rates_and_dates(int singles, decimal singleRate, int doubles, decimal doubleRate, int endOffsetDays, string message)
    {
        await using var db = TestDbContextFactory.Create();
        var start = new DateOnly(2026, 11, 5);

        var result = await Controller(db).Create(Dto(1, 1, singles, singleRate, doubles, doubleRate, start, start.AddDays(endOffsetDays)), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal(message, MessageOf(result));
    }

    [Fact]
    public async Task Viewers_cannot_change_contracts()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db));
        var controller = Controller(db, AppRole.Viewer);

        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ContractsController), nameof(ContractsController.Create));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ContractsController), nameof(ContractsController.Update));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ContractsController), nameof(ContractsController.Delete));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ContractsController), nameof(ContractsController.CreateLink));
    }

    [Fact]
    public async Task Update_rejects_a_row_version_that_is_not_valid_and_accepts_a_missing_one()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db));

        Assert.Equal(400, StatusOf(await Controller(db).Update(contract.Id, Dto(dr.Id, contract.HotelId) with { RowVersion = "not base64!" }, default)));
        Assert.Equal(200, StatusOf(await Controller(db).Update(contract.Id, Dto(dr.Id, contract.HotelId), default)));
    }

    [Fact]
    public async Task SetLodgingRequests_replaces_the_set_and_rejects_requests_from_another_disaster_response()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, 1);
        var otherDr = Seed.DisasterResponse(db, 2);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db));
        var attached = Seed.LodgingRequest(db, dr, "1-26-0001", contract: contract);
        var added = Seed.LodgingRequest(db, dr, "1-26-0002");
        var foreign = Seed.LodgingRequest(db, otherDr, "2-26-0001");

        Assert.Equal(400, StatusOf(await Controller(db).SetLodgingRequests(contract.Id, new SetContractLodgingRequestsDto([foreign.Id]), default)));

        var result = ValueOf(await Controller(db).SetLodgingRequests(contract.Id, new SetContractLodgingRequestsDto([added.Id]), default));

        Assert.Equal([added.Id], result.LodgingRequestIds);
        Assert.Null(db.LodgingRequests.Single(l => l.Id == attached.Id).ContractId);
        Assert.Equal(LodgingRequestStatus.InProgress, db.LodgingRequests.Single(l => l.Id == added.Id).Status);
    }

    [Fact]
    public async Task SetLodgingRequests_lets_a_request_be_on_several_contracts_and_keeps_the_first_as_primary()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var first = Seed.Contract(db, dr, Seed.Hotel(db));
        var second = Seed.Contract(db, dr, Seed.Hotel(db));
        var request = Seed.LodgingRequest(db, dr, "1-26-0001");

        ValueOf(await Controller(db).SetLodgingRequests(first.Id, new SetContractLodgingRequestsDto([request.Id]), default));
        var onSecond = ValueOf(await Controller(db).SetLodgingRequests(second.Id, new SetContractLodgingRequestsDto([request.Id]), default));

        Assert.Equal([request.Id], onSecond.LodgingRequestIds);
        Assert.Equal(first.Id, db.LodgingRequests.Single().ContractId);
        Assert.Equal(1, db.ContractLodgingRequests.Count(a => a.ContractId == second.Id));
        Assert.Equal([request.Id], ValueOf(await Controller(db).GetById(first.Id, default)).LodgingRequestIds);
        Assert.Equal([request.Id], ValueOf(await Controller(db).GetById(second.Id, default)).LodgingRequestIds);

        // Detaching from the primary contract hands the request to the other one; detaching from that leaves it on none.
        ValueOf(await Controller(db).SetLodgingRequests(first.Id, new SetContractLodgingRequestsDto([]), default));
        Assert.Equal(second.Id, db.LodgingRequests.Single().ContractId);
        Assert.Empty(db.ContractLodgingRequests);
        ValueOf(await Controller(db).SetLodgingRequests(second.Id, new SetContractLodgingRequestsDto([]), default));
        Assert.Null(db.LodgingRequests.Single().ContractId);
    }

    [Fact]
    public async Task Delete_hides_a_contract_even_while_lodging_requests_are_attached()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db));
        Seed.LodgingRequest(db, dr, "123-26-0001", contract: contract);

        Assert.Equal(204, StatusOf(await Controller(db).Delete(contract.Id, default)));
        Assert.True(db.Contracts.Single().IsHidden);
    }

    [Fact]
    public async Task Confirmation_and_PO_numbers_are_trimmed_saved_and_the_PO_is_only_kept_for_Direct_Bill()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);

        var created = ValueOf(await Controller(db).Create(
            Dto(dr.Id, hotel.Id) with { ConfirmationNumber = "  CONF-1  ", DirectBillPoNumber = " PO-9 " }, default));
        Assert.Equal(("CONF-1", "PO-9"), (created.ConfirmationNumber, created.DirectBillPoNumber));

        var card = ValueOf(await Controller(db).Update(created.Id,
            Dto(dr.Id, hotel.Id) with { PaymentMethod = PaymentMethod.CreditCard, ConfirmationNumber = " ", DirectBillPoNumber = "PO-9" }, default));
        Assert.Null(card.DirectBillPoNumber);
        Assert.Null(card.ConfirmationNumber);
    }

    [Theory]
    [InlineData(true, true)]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(false, false)]
    public async Task A_contract_keeps_only_the_details_its_payment_method_asks_for(bool isCard, bool requiresDescription)
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        db.LookupValues.Add(new LookupValue
        {
            Category = LookupCategory.PaymentMethod,
            Code = "P-Card",
            Name = "P-Card",
            SortOrder = 30,
            IsCard = isCard,
            RequiresDescription = requiresDescription,
        });
        await db.SaveChangesAsync();

        var created = ValueOf(await Controller(db).Create(
            Dto(dr.Id, hotel.Id) with { PaymentMethod = "P-Card", CardLastFour = "1234", CardFundedAmount = 500m, DirectBillPoNumber = "PO-9" }, default));

        Assert.Equal(isCard ? "1234" : null, created.CardLastFour);
        Assert.Equal(isCard ? 500m : null, created.CardFundedAmount);
        Assert.Equal(requiresDescription ? "PO-9" : null, created.DirectBillPoNumber);
    }

    [Fact]
    public async Task Confirmation_and_PO_numbers_longer_than_255_characters_are_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var tooLong = new string('9', 256);

        Assert.Equal(400, StatusOf(await Controller(db).Create(Dto(dr.Id, hotel.Id) with { ConfirmationNumber = tooLong }, default)));
        Assert.Equal(400, StatusOf(await Controller(db).Create(Dto(dr.Id, hotel.Id) with { DirectBillPoNumber = tooLong }, default)));
        Assert.Empty(db.Contracts);
    }

    [Fact]
    public async Task Amendment_carries_the_confirmation_and_PO_numbers_forward()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;
        var original = db.Contracts.Single();
        original.ConfirmationNumber = "CONF-1";
        original.DirectBillPoNumber = "PO-9";
        await db.SaveChangesAsync();

        var amended = ValueOf(await Controller(db).CreateAmendment(contractPk, Amendment(deltaSingle: -1), default));

        Assert.Equal(("CONF-1", "PO-9"), (amended.ConfirmationNumber, amended.DirectBillPoNumber));
    }

    private static async Task<(ApplicationDbContext db, int contractPk)> ContractWithOriginalRequest()
    {
        var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), contractId: 7, singleRooms: 3, doubleRooms: 2);
        Seed.LodgingRequest(db, dr, "123-26C-Smith-01", Seed.Client(db, dr), contract);
        await Task.CompletedTask;
        return (db, contract.Id);
    }

    private static CreateContractAmendmentDto Amendment(int? requestId = null, bool generate = true, int deltaSingle = 0, int deltaDouble = 0,
        string description = "", string? generatedId = null, string action = LodgingRequestActionType.Extension) =>
        new(requestId, description, new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 9), action, generate, deltaSingle, deltaDouble,
            GeneratedRequestId: generatedId);

    [Fact]
    public async Task Amendment_creates_the_next_draft_version_with_a_described_room_change_and_new_request()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;

        var result = await Controller(db).CreateAmendment(contractPk, Amendment(deltaSingle: -1, description: "Guest left"), default);

        var amended = ValueOf(result);
        Assert.Equal(7, amended.ContractId);
        Assert.Equal(1, amended.Version);
        Assert.Equal(ContractStatus.Draft, amended.Status);
        Assert.Equal(2, amended.SingleRoomCount);
        Assert.Equal("Single rooms: 3 to 2; Guest left", amended.ChangeDescription);
        Assert.Equal("123-26C-Smith-02", amended.VersionRequestId);
    }

    [Fact]
    public async Task Amendment_without_changes_uses_the_default_description()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;

        Assert.Equal("Contract terms updated", ValueOf(await Controller(db).CreateAmendment(contractPk, Amendment(), default)).ChangeDescription);
    }

    [Fact]
    public async Task Amendment_rejects_adding_rooms_or_cancelling_too_many()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;

        Assert.Contains("can only reduce room counts", MessageOf(await Controller(db).CreateAmendment(contractPk, Amendment(deltaSingle: 1), default)));
        Assert.Equal("Cannot cancel more rooms than the current Contract contains.",
            MessageOf(await Controller(db).CreateAmendment(contractPk, Amendment(deltaDouble: -3), default)));
    }

    [Fact]
    public async Task Amendment_requires_a_request_or_generating_one()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;

        Assert.Equal("Select a Lodging Request or choose Generate Request ID.",
            MessageOf(await Controller(db).CreateAmendment(contractPk, Amendment(generate: false), default)));
    }

    [Fact]
    public async Task Amendment_rejects_a_duplicate_or_too_long_custom_request_id()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;

        Assert.Equal(409, StatusOf(await Controller(db).CreateAmendment(contractPk, Amendment(generatedId: "123-26C-Smith-01"), default)));
        Assert.Equal("Request ID cannot exceed 50 characters.",
            MessageOf(await Controller(db).CreateAmendment(contractPk, Amendment(generatedId: new string('x', 51)), default)));
    }

    [Fact]
    public async Task Amendment_rejects_unsupported_actions_and_inverted_dates()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;

        Assert.Equal(400, StatusOf(await Controller(db).CreateAmendment(contractPk, Amendment(action: LodgingRequestActionType.New), default)));
        Assert.Equal(400, StatusOf(await Controller(db).CreateAmendment(contractPk,
            new CreateContractAmendmentDto(null, "", new DateOnly(2026, 11, 9), new DateOnly(2026, 11, 1), GenerateNewRequestId: true), default)));
    }

    [Fact]
    public async Task Amendment_closes_the_previous_version_copies_status_and_puts_the_request_in_progress_with_room_deltas()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;
        var previous = db.Contracts.Single(c => c.Id == contractPk);
        previous.Status = ContractStatus.Executed;
        await db.SaveChangesAsync();

        var amended = ValueOf(await Controller(db).CreateAmendment(contractPk, Amendment(deltaSingle: -1, deltaDouble: -2), default));

        Assert.Equal(new DateOnly(2026, 11, 1), db.Contracts.Single(c => c.Id == contractPk).EndDate);
        Assert.Equal(ContractStatus.Executed, amended.Status);
        var request = db.LodgingRequests.Single(l => l.RequestId == amended.VersionRequestId);
        Assert.Equal(amended.Id, request.ContractId);
        Assert.Equal(0, request.NumberSingleRoomsAssigned);
        Assert.Equal(0, request.NumberDoubleRoomsAssigned);
        Assert.Equal(LodgingRequestStatus.InProgress, request.Status);
        Assert.Equal(DateOnly.FromDateTime(DateTime.UtcNow), request.RequestDate);
    }

    [Fact]
    public async Task Amendment_carries_existing_requests_forward_and_puts_a_selected_request_in_progress()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;
        var dr = db.DisasterResponses.Single();
        var selected = Seed.LodgingRequest(db, dr, "123-26C-Smith-02");
        selected.ActionType = LodgingRequestActionType.Extension;
        await db.SaveChangesAsync();

        var amended = ValueOf(await Controller(db).CreateAmendment(contractPk, Amendment(requestId: selected.Id, generate: false), default));

        Assert.Equal(2, amended.LodgingRequestIds.Count);
        Assert.All(db.LodgingRequests, l => Assert.Equal(amended.Id, l.ContractId));
        Assert.Equal(LodgingRequestStatus.InProgress, db.LodgingRequests.Single(l => l.Id == selected.Id).Status);
        Assert.Equal("123-26C-Smith-02", amended.VersionRequestId);
    }

    [Theory]
    [InlineData("Extension", "2026-11-01", "2026-11-05", "New End date must be after the current end date.")]
    [InlineData("Cancellation", "2026-10-30", "2026-11-05", "New start date must be after the current start date and before the existing end date.")]
    [InlineData("Cancellation", "2026-11-05", "2026-11-05", "New start date must be after the current start date and before the existing end date.")]
    [InlineData("Cancellation", "2026-11-02", "2026-11-06", "New End Date cannot be after the current end date.")]
    public async Task Amendment_enforces_the_canvas_date_rules(string action, string start, string end, string message)
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;
        var dto = new CreateContractAmendmentDto(null, "", DateOnly.Parse(start), DateOnly.Parse(end),
            action, true);

        Assert.Equal(message, MessageOf(await Controller(db).CreateAmendment(contractPk, dto, default)));
    }

    [Fact]
    public async Task Cancellation_with_valid_dates_is_accepted()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;
        var dto = new CreateContractAmendmentDto(null, "", new DateOnly(2026, 11, 3), new DateOnly(2026, 11, 5),
            LodgingRequestActionType.Cancellation, true, RoomDeltaSingle: -1);

        var amended = ValueOf(await Controller(db).CreateAmendment(contractPk, dto, default));

        Assert.Equal(new DateOnly(2026, 11, 3), amended.StartDate);
        Assert.Equal(new DateOnly(2026, 11, 3), db.Contracts.Single(c => c.Id == contractPk).EndDate);
    }

    [Fact]
    public async Task Cancellation_cannot_reduce_rooms_below_what_is_assigned_to_requests()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;
        var contract = db.Contracts.Single(c => c.Id == contractPk);
        contract.SingleRoomCount = 2;
        db.LodgingRequests.First(l => l.ContractId == contractPk).NumberSingleRoomsAssigned = 2;
        await db.SaveChangesAsync();
        var dto = new CreateContractAmendmentDto(null, "", new DateOnly(2026, 11, 3), new DateOnly(2026, 11, 5),
            LodgingRequestActionType.Cancellation, true, RoomDeltaSingle: -1);

        var result = await Controller(db).CreateAmendment(contractPk, dto, default);

        Assert.Equal(400, StatusOf(result));
        Assert.Contains("already assigned", MessageOf(result));
    }

    [Fact]
    public async Task Cancellation_never_stores_a_negative_assigned_room_count_on_the_request()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;
        var dto = new CreateContractAmendmentDto(null, "", new DateOnly(2026, 11, 3), new DateOnly(2026, 11, 5),
            LodgingRequestActionType.Cancellation, true, RoomDeltaSingle: -1);

        await Controller(db).CreateAmendment(contractPk, dto, default);

        Assert.DoesNotContain(db.LodgingRequests,
            l => l.NumberSingleRoomsAssigned < 0 || l.NumberDoubleRoomsAssigned < 0 || l.NumberAdaRoomsAssigned < 0 || l.NumberConferenceRoomsAssigned < 0);
    }

    [Fact]
    public async Task Amendment_preview_saves_nothing_and_the_edits_are_what_gets_saved()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;
        db.Contracts.Single(c => c.Id == contractPk).SingleRoomCount = 5;
        await db.SaveChangesAsync();
        var (contracts, requests) = (db.Contracts.Count(), db.LodgingRequests.Count());
        var dto = new CreateContractAmendmentDto(null, "", new DateOnly(2026, 11, 3), new DateOnly(2026, 11, 5),
            LodgingRequestActionType.Cancellation, true, RoomDeltaSingle: -1);

        var draft = ValueOf(await Controller(db).PreviewAmendment(contractPk, dto, default));

        Assert.Equal(4, draft.SingleRoomCount);
        Assert.Equal((contracts, requests), (db.Contracts.Count(), db.LodgingRequests.Count()));
        Assert.False(db.ChangeTracker.HasChanges());

        var edits = new UpsertContractDto(draft.DisasterResponseId, draft.HotelId, draft.ReservationType, draft.StartDate, draft.EndDate,
            3, draft.DoubleRoomCount, draft.AdaRoomCount, draft.ConferenceRoomCount, 99m, draft.DoubleRoomRate, draft.AdaRoomRate,
            draft.ConferenceRoomRate, draft.CancellationPolicy, draft.PaymentMethod, draft.CardLastFour, draft.CardFundedAmount,
            draft.DailyPetFee, draft.OneTimePetFee, draft.DailyParkingFee, draft.ArePetsAllowed, draft.DailyTaxRate, "Edited before saving");
        var saved = ValueOf(await Controller(db).CreateAmendment(contractPk, dto with { Edits = edits }, default));

        Assert.Equal(3, saved.SingleRoomCount);
        Assert.Equal(99m, saved.SingleRoomRate);
        Assert.Equal("Edited before saving", saved.Notes);
        Assert.Equal((contracts + 1, requests + 1), (db.Contracts.Count(), db.LodgingRequests.Count()));
    }

    [Fact]
    public async Task Preview_suggests_the_next_request_id_from_the_original_request()
    {
        var (db, contractPk) = await ContractWithOriginalRequest();
        await using var _ = db;

        var preview = ValueOf(await Controller(db).PreviewAmendmentRequestId(contractPk, null, LodgingRequestActionType.Extension, default));

        Assert.Equal(new AmendmentRequestIdPreviewDto("123-26C-Smith-02", "123-26C-Smith-01"), preview);
    }

    [Theory]
    [InlineData("", "https://example.org", "Name is required.")]
    [InlineData("Folder", "not a url", "Url must be a valid absolute http(s) URL.")]
    [InlineData("Folder", "ftp://example.org/file", "Url must be a valid absolute http(s) URL.")]
    [InlineData("Folder", "javascript:alert(1)", "Url must be a valid absolute http(s) URL.")]
    public async Task CreateLink_validates_name_and_http_urls(string name, string url, string message)
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));

        Assert.Equal(message, MessageOf(await Controller(db).CreateLink(contract.Id, new CreateContractLinkDto(name, url), default)));
    }

    [Fact]
    public async Task CreateLink_saves_a_valid_link()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));

        var link = ValueOf(await Controller(db).CreateLink(contract.Id, new CreateContractLinkDto("Folder", "https://example.org/f"), default));

        Assert.Equal("https://example.org/f", link.Url);
        Assert.Single(db.ContractLinks);
    }

    /// <summary>A fake upload. Non-empty content gets the magic bytes its extension requires, like a real file would have.</summary>
    private static IFormFile File(string name, string content = "data", bool withSignature = true)
    {
        var magic = content.Length == 0 || !withSignature ? "" : Path.GetExtension(name).ToLowerInvariant() switch
        {
            ".pdf" => "%PDF-",
            ".png" => "\u0089PNG",
            ".docx" or ".xlsx" => "PK\u0003\u0004",
            ".doc" => "ÐÏ\u0011à",
            _ => "",
        };
        var bytes = Encoding.Latin1.GetBytes(magic).Concat(Encoding.UTF8.GetBytes(content)).ToArray();
        return new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", name) { Headers = new HeaderDictionary(), ContentType = "application/pdf" };
    }

    [Theory]
    [InlineData("contract.exe")]
    [InlineData("script.js")]
    [InlineData("noextension")]
    public async Task UploadDocument_rejects_disallowed_file_types(string fileName)
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var storage = new FakeStorage();

        var result = await Controller(db, storage: storage).UploadDocument(contract.Id, File(fileName), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Empty(storage.Saved);
    }

    [Fact]
    public async Task UploadDocument_rejects_an_empty_file()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));

        Assert.Equal("No file was uploaded.", MessageOf(await Controller(db).UploadDocument(contract.Id, File("a.pdf", ""), default)));
    }

    [Fact]
    public async Task Upload_refuses_a_file_whose_contents_do_not_match_its_extension()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var storage = new FakeStorage();

        var result = await Controller(db, storage: storage).UploadDocument(contract.Id, File("page.pdf", "<html><script>alert(1)</script>", withSignature: false), default);

        Assert.Equal("The file's contents do not match its extension.", MessageOf(result));
        Assert.Empty(storage.Saved);
    }


    [Fact]
    public async Task Admin_only_documents_and_links_are_flagged_for_admins_and_hidden_from_everyone_else()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var storage = new FakeStorage();

        var adminDoc = ValueOf(await Controller(db, AppRole.Admin, storage).UploadDocument(contract.Id, File("secret.pdf"), default, adminOnly: true));
        var publicDoc = ValueOf(await Controller(db, AppRole.Admin, storage).UploadDocument(contract.Id, File("open.pdf"), default));
        Assert.True(adminDoc.AdminOnly);
        Assert.False(publicDoc.AdminOnly);
        await Controller(db, AppRole.Admin).CreateLink(contract.Id, new CreateContractLinkDto("Secret", "https://a.example", AdminOnly: true), default);
        await Controller(db, AppRole.Admin).CreateLink(contract.Id, new CreateContractLinkDto("Open", "https://b.example"), default);

        var asAdmin = ValueOf(await Controller(db, AppRole.Admin).GetById(contract.Id, default));
        Assert.Equal(2, asAdmin.Documents.Count);
        Assert.Equal(2, asAdmin.Links.Count);
        Assert.Contains(asAdmin.Documents, d => d.AdminOnly);
        Assert.Contains(asAdmin.Links, l => l.AdminOnly);

        var asEditor = ValueOf(await Controller(db, AppRole.FullAccess).GetById(contract.Id, default));
        Assert.Equal(["open.pdf"], asEditor.Documents.Select(d => d.FileName));
        Assert.Equal(["Open"], asEditor.Links.Select(l => l.Name));
        Assert.Single(ValueOf(await Controller(db, AppRole.Viewer).GetAll(null, default)).Single().Documents);

        Assert.Equal(404, StatusOf(await Controller(db, AppRole.FullAccess).DownloadDocument(contract.Id, adminDoc.Id, default)));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ContractsController), nameof(ContractsController.UploadDocument));
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ContractsController), nameof(ContractsController.CreateLink));
    }
    [Fact]
    public async Task Upload_then_delete_document_stores_and_removes_the_file()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var storage = new FakeStorage();

        var doc = ValueOf(await Controller(db, storage: storage).UploadDocument(contract.Id, File("Signed.PDF"), default));
        Assert.Equal([$"{contract.Id}/Signed.PDF"], storage.Saved);

        Assert.Equal(204, StatusOf(await Controller(db, storage: storage).DeleteDocument(contract.Id, doc.Id, default)));
        Assert.Equal(storage.Saved, storage.Deleted);
        Assert.Empty(db.ContractDocuments);
    }

    [Fact]
    public async Task Documents_are_scoped_to_their_contract()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var mine = Seed.Contract(db, dr, hotel, contractId: 1);
        var other = Seed.Contract(db, dr, hotel, contractId: 2);
        var doc = ValueOf(await Controller(db).UploadDocument(mine.Id, File("a.pdf"), default));

        Assert.Equal(404, StatusOf(await Controller(db).DownloadDocument(other.Id, doc.Id, default)));
        Assert.Equal(404, StatusOf(await Controller(db).DeleteDocument(other.Id, doc.Id, default)));
    }

    [Fact]
    public async Task Contract_list_exposes_the_VCN_numbers_of_its_staff_requests()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, drNumber: 123, fiscalYear: 2026);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), contractId: 7);
        var plain = Seed.Contract(db, dr, Seed.Hotel(db, "Other Inn"), contractId: 8);
        var staff = Seed.LodgingRequest(db, dr, "123-26-0002", contract: contract);
        staff.StaffRequestNumber = " 123-0002 ";
        var second = Seed.LodgingRequest(db, dr, "123-26-0003", contract: contract);
        second.StaffRequestNumber = "123-0001";
        var duplicate = Seed.LodgingRequest(db, dr, "123-26-0002-A1", contract: contract);
        duplicate.StaffRequestNumber = "123-0002";                                   // an amendment carries the same VCN: listed once
        Seed.LodgingRequest(db, dr, "123-26C-Smith-01", contract: contract);        // client request: no VCN
        db.SaveChanges();

        var all = ValueOf(await Controller(db).GetAll(null, default));

        Assert.Equal(["123-0001", "123-0002"], all.Single(c => c.ContractId == 7).StaffRequestNumbers);
        Assert.Empty(all.Single(c => c.ContractId == 8).StaffRequestNumbers);
    }

    [Fact]
    public async Task A_staff_contract_only_accepts_staff_lodging_requests()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, drNumber: 123, fiscalYear: 2026);
        var staffContract = Seed.Contract(db, dr, Seed.Hotel(db), contractId: 7);
        staffContract.ReservationType = ReservationType.Staff;
        var clientContract = Seed.Contract(db, dr, Seed.Hotel(db, "Other Inn"), contractId: 8);
        var client = Seed.Client(db, dr);
        var clientRequest = Seed.LodgingRequest(db, dr, "123-26C-Smith-01", client: client);
        var staffRequest = Seed.LodgingRequest(db, dr, "123-26-0001");
        staffRequest.StaffRequestNumber = "123-0001";
        db.SaveChanges();

        var rejected = await Controller(db).SetLodgingRequests(staffContract.Id, new SetContractLodgingRequestsDto([staffRequest.Id, clientRequest.Id]), default);
        Assert.Equal(400, StatusOf(rejected));
        Assert.Contains("123-26C-Smith-01", Assert.IsType<BadRequestObjectResult>(rejected.Result).Value!.ToString());
        Assert.Empty(db.LodgingRequests.Where(l => l.ContractId == staffContract.Id));              // nothing was attached

        var accepted = ValueOf(await Controller(db).SetLodgingRequests(staffContract.Id, new SetContractLodgingRequestsDto([staffRequest.Id]), default));
        Assert.Equal(1, accepted.LodgingRequestCount);

        // Client contracts are unaffected.
        Assert.Equal(1, ValueOf(await Controller(db).SetLodgingRequests(clientContract.Id, new SetContractLodgingRequestsDto([clientRequest.Id]), default)).LodgingRequestCount);
    }
}
