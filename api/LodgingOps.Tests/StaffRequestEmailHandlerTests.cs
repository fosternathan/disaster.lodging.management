using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using static LodgingOps.Tests.ImportEmailFixtures;

namespace LodgingOps.Tests;

public class StaffRequestEmailHandlerTests
{
    private const string RequestSubject = "570-2027 Request 570-0335 - Example";
    private const string ModificationSubject = "570-2027 Modification 570-0336 - Example";
    private const string CancellationSubject = "570-2027 Cancellation 570-0347 - Example";

    private static StaffRequestEmailHandler HandlerFor(ApplicationDbContext db) =>
        new(db, new LodgingRequestService(db, new RequestIdGenerator(db)));

    /// <summary>Disaster Response 570 / 2027: Open, with Import Lodging Requests switched on unless told otherwise.</summary>
    private static DisasterResponse ImportReadyDr(ApplicationDbContext db, bool importEnabled = true, DisasterResponseStatus status = DisasterResponseStatus.Open)
    {
        var dr = Seed.DisasterResponse(db, 570, 2027, status, "Perry County");
        db.DisasterResponseFeatureFlags.Add(new DisasterResponseFeatureFlag { DisasterResponseId = dr.Id, FeatureKey = StaffRequestEmailHandler.ImportFlagKey, IsEnabled = importEnabled });
        db.SaveChanges();
        return dr;
    }

    /// <summary>An existing staff request (as if imported earlier) that a modification or cancellation refers to.</summary>
    private static async Task<LodgingRequestDto> ExistingStaffRequest(ApplicationDbContext db, DisasterResponse dr, string number, int rooms)
    {
        var dto = new CreateLodgingRequestDto(dr.Id, null, "pat.example@example.org", new DateOnly(2026, 9, 1), null, null, 0, false, 8, number, rooms, 0, NumberOfRooms: rooms);
        return await new LodgingRequestService(db, new RequestIdGenerator(db)).CreateAsync(dto, default);
    }

    private static async Task<ImportLogEntry> OnlyLogEntry(ApplicationDbContext db) => await db.ImportLog.AsNoTracking().SingleAsync();

    // ---- Logging of emails that cannot be imported ---------------------------------------------------

    [Fact]
    public async Task A_subject_that_is_not_a_staff_request_is_logged_as_ignored()
    {
        await using var db = TestDbContextFactory.Create();

        var handled = await HandlerFor(db).HandleAsync(Email("Lunch on Friday?", "hi"), default);

        Assert.True(handled); // marked read, not retried
        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.Ignored, log.Outcome);
        Assert.Equal("Lunch on Friday?", log.Subject);
        Assert.Empty(db.LodgingRequests);
    }

    [Fact]
    public async Task A_dr_that_is_not_found_is_logged_and_creates_nothing()
    {
        await using var db = TestDbContextFactory.Create();

        var handled = await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText()), default);

        Assert.True(handled);
        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.DrNotFound, log.Outcome);
        Assert.Contains("570-2027", log.Message);
        Assert.Null(log.DisasterResponseId);
        Assert.Empty(db.LodgingRequests);
    }

    [Fact]
    public async Task A_closed_dr_is_logged_with_its_id_and_creates_nothing()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db, status: DisasterResponseStatus.Closed);

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText()), default);

        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.DrNotOpen, log.Outcome);
        Assert.Contains("not Open", log.Message);
        Assert.DoesNotContain("not enabled", log.Message);
        Assert.Equal(dr.Id, log.DisasterResponseId);
        Assert.Empty(db.LodgingRequests);
    }

    [Fact]
    public async Task A_dr_without_lodging_import_enabled_is_logged_and_creates_nothing()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db, importEnabled: false);

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText()), default);

        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.ImportNotEnabled, log.Outcome);
        Assert.Contains("Import Lodging Requests is not enabled", log.Message);
        Assert.Equal(dr.Id, log.DisasterResponseId);
        Assert.Empty(db.LodgingRequests);
    }

    [Fact]
    public async Task A_dr_with_no_import_flag_row_at_all_counts_as_not_enabled()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, 570, 2027);

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText()), default);

        Assert.Equal(ImportOutcome.ImportNotEnabled, (await OnlyLogEntry(db)).Outcome);
    }

    [Fact]
    public async Task A_dr_that_is_both_closed_and_not_enabled_says_both_in_the_log()
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db, importEnabled: false, status: DisasterResponseStatus.Closed);

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText()), default);

        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.DrNotOpen, log.Outcome);
        Assert.Contains("not Open and Import Lodging Requests is not enabled", log.Message);
    }

    [Fact]
    public async Task The_dr_is_matched_on_both_number_and_fiscal_year()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, 570, 2026); // right number, wrong year

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText()), default);

        Assert.Equal(ImportOutcome.DrNotFound, (await OnlyLogEntry(db)).Outcome);
    }

    // ---- Requests ----------------------------------------------------------------------------------------

    [Fact]
    public async Task A_request_becomes_a_staff_request_with_staff_rooms_and_the_total()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db);

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText(beds: "3", ada: "2")), default);

        var request = await db.LodgingRequests.AsNoTracking().SingleAsync();
        Assert.Null(request.ClientId);
        Assert.Equal(dr.Id, request.DisasterResponseId);
        Assert.Equal("570-0335", request.StaffRequestNumber);
        Assert.Equal(3, request.StaffRoomsNeeded);
        Assert.Equal(2, request.StaffAdaRoomsNeeded);
        Assert.Equal(0, request.NumberOfRooms); // beds do not set Nbr. Rooms
        Assert.True(request.NeedsAdaRoom);
        Assert.Equal(8, request.LengthOfStayDays);
        Assert.Equal("pat.example@example.org", request.RequestorEmail);
        Assert.False(string.IsNullOrWhiteSpace(request.RequestorName));
        Assert.Equal(new DateOnly(2026, 9, 21), request.RequestDate); // the Start Date, not the day the email arrived
        Assert.Contains("Coburn United Methodist Church", request.Notes);
        Assert.Contains("Requested by: Pat Example", request.Notes);

        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.Imported, log.Outcome);
        Assert.Equal(request.RequestId, log.RequestId);
        Assert.Equal(dr.Id, log.DisasterResponseId);
    }

    [Theory]
    [InlineData("", "09/29/2026", "2026-09-10", 1)] // no start: the day the email arrived
    [InlineData("", "", "2026-09-10", 1)]
    [InlineData("09/21/2026", "", "2026-09-21", 1)] // a start alone is still the effective date
    public async Task A_request_missing_dates_falls_back_for_the_effective_date_and_nights(string start, string end, string effective, int nights)
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db);

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText(start: start, end: end)), default);

        var request = await db.LodgingRequests.AsNoTracking().SingleAsync();
        Assert.Equal(DateOnly.Parse(effective, System.Globalization.CultureInfo.InvariantCulture), request.RequestDate);
        Assert.Equal(nights, request.LengthOfStayDays);
    }

    [Fact]
    public async Task Blank_ada_beds_means_zero_ada_rooms_and_no_ada_flag()
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db);

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText(beds: "4", ada: "")), default);

        var request = await db.LodgingRequests.AsNoTracking().SingleAsync();
        Assert.Equal(4, request.StaffRoomsNeeded);
        Assert.Equal(0, request.StaffAdaRoomsNeeded);
        Assert.Equal(0, request.NumberOfRooms);
        Assert.False(request.NeedsAdaRoom);
    }

    [Fact]
    public async Task A_request_with_no_beds_is_rejected_with_a_reason()
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db);

        var handled = await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText(beds: "", ada: "")), default);

        Assert.True(handled);
        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.Rejected, log.Outcome);
        Assert.Contains("no beds", log.Message);
        Assert.Empty(db.LodgingRequests);
    }

    [Fact]
    public async Task A_request_number_that_was_already_imported_is_logged_as_a_duplicate()
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db);
        var handler = HandlerFor(db);
        await handler.HandleAsync(Email(RequestSubject, RequestText(), messageId: "<first@example.org>"), default);

        await handler.HandleAsync(Email(RequestSubject, RequestText(), messageId: "<second@example.org>"), default);

        Assert.Single(db.LodgingRequests);
        var duplicate = await db.ImportLog.AsNoTracking().SingleAsync(l => l.Outcome == ImportOutcome.Duplicate);
        Assert.Contains("570-0335", duplicate.Message);
        Assert.Equal((await db.LodgingRequests.SingleAsync()).RequestId, duplicate.RequestId);
    }

    [Fact]
    public async Task The_same_email_is_never_processed_twice()
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db);
        var handler = HandlerFor(db);
        var email = Email(RequestSubject, RequestText());

        Assert.True(await handler.HandleAsync(email, default));
        Assert.True(await handler.HandleAsync(email, default));

        Assert.Single(db.LodgingRequests);
        Assert.Single(db.ImportLog); // the second pass added nothing
    }

    [Fact]
    public async Task A_rejected_email_is_not_reprocessed_even_after_the_dr_is_fixed()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db, importEnabled: false);
        var handler = HandlerFor(db);
        var email = Email(RequestSubject, RequestText());
        await handler.HandleAsync(email, default);

        db.DisasterResponseFeatureFlags.Single().IsEnabled = true;
        db.SaveChanges();
        await handler.HandleAsync(email, default);

        Assert.Empty(db.LodgingRequests); // the sender has to send it again
        Assert.Equal(ImportOutcome.ImportNotEnabled, (await OnlyLogEntry(db)).Outcome);
        Assert.Equal(dr.Id, (await OnlyLogEntry(db)).DisasterResponseId);
    }

    [Fact]
    public async Task A_request_number_in_the_body_that_disagrees_with_the_subject_is_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db);

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText(number: "570-9999")), default);

        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.Rejected, log.Outcome);
        Assert.Contains("570-0335", log.Message);
        Assert.Contains("570-9999", log.Message);
        Assert.Empty(db.LodgingRequests);
    }

    // ---- Modifications (extensions) ------------------------------------------------------------------

    [Fact]
    public async Task A_modification_becomes_an_extension_of_the_original_request()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db);
        var original = await ExistingStaffRequest(db, dr, "570-0188", rooms: 1);

        await HandlerFor(db).HandleAsync(Email(ModificationSubject, html: ModificationHtml()), default);

        var extension = await db.LodgingRequests.AsNoTracking().SingleAsync(l => l.ActionType == LodgingRequestActionType.Extension);
        Assert.Equal("570-0188", extension.StaffRequestNumber);
        Assert.Contains("La Quinta Inn - Grove City", extension.Notes);
        Assert.Contains("new end date 09/24/2026", extension.Notes);

        var log = await db.ImportLog.AsNoTracking().SingleAsync();
        Assert.Equal(ImportOutcome.Imported, log.Outcome);
        Assert.Equal(extension.RequestId, log.RequestId);
        Assert.NotEqual(original.RequestId, log.RequestId);
    }

    [Fact]
    public async Task A_modification_that_does_not_extend_any_room_is_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db);
        await ExistingStaffRequest(db, dr, "570-0188", rooms: 1);

        await HandlerFor(db).HandleAsync(Email(ModificationSubject, html: ModificationHtml(originalEnd: "09/24/2026", newEnd: "09/21/2026")), default);

        var log = await db.ImportLog.AsNoTracking().SingleAsync();
        Assert.Equal(ImportOutcome.Rejected, log.Outcome);
        Assert.Contains("does not extend", log.Message);
        Assert.DoesNotContain(db.LodgingRequests, l => l.ActionType == LodgingRequestActionType.Extension);
    }

    // ---- Cancellations ---------------------------------------------------------------------------------

    [Fact]
    public async Task A_cancellation_cancels_one_room_per_table_row_and_leaves_the_original_status()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db);
        var original = await ExistingStaffRequest(db, dr, "570-0312", rooms: 5);

        await HandlerFor(db).HandleAsync(Email(CancellationSubject, CancellationText(rooms: 5)), default);

        var cancellation = await db.LodgingRequests.AsNoTracking().SingleAsync(l => l.ActionType == LodgingRequestActionType.Cancellation);
        Assert.Equal("570-0312", cancellation.StaffRequestNumber);
        Assert.Equal(5, cancellation.NumberOfRooms);
        Assert.Equal(0, cancellation.StaffRoomsNeeded);
        Assert.Contains("Super 8 Hotel - Coshocton", cancellation.Notes);
        Assert.Equal(original.Status, (await db.LodgingRequests.AsNoTracking().SingleAsync(l => l.Id == original.Id)).Status);
        Assert.Equal(ImportOutcome.Imported, (await db.ImportLog.AsNoTracking().SingleAsync()).Outcome);
    }

    [Fact]
    public async Task A_cancellation_of_more_rooms_than_the_original_had_is_imported()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db);
        await ExistingStaffRequest(db, dr, "570-0312", rooms: 2);

        await HandlerFor(db).HandleAsync(Email(CancellationSubject, CancellationText(rooms: 5)), default);

        var log = await db.ImportLog.AsNoTracking().SingleAsync();
        Assert.Equal(ImportOutcome.Imported, log.Outcome);
        Assert.Equal(5, db.LodgingRequests.Single(l => l.ActionType == LodgingRequestActionType.Cancellation).NumberOfRooms);
    }

    // ---- Problems shared by modifications and cancellations --------------------------------------------

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task An_original_request_that_does_not_exist_is_logged(bool modification)
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db);

        var email = modification ? Email(ModificationSubject, html: ModificationHtml()) : Email(CancellationSubject, CancellationText());
        await HandlerFor(db).HandleAsync(email, default);

        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.OriginalNotFound, log.Outcome);
        Assert.Contains(modification ? "570-0188" : "570-0312", log.Message);
        Assert.Equal(dr.Id, log.DisasterResponseId);
        Assert.Empty(db.LodgingRequests);
    }

    [Fact]
    public async Task An_original_on_a_different_disaster_response_is_not_found()
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db);
        var other = Seed.DisasterResponse(db, 999, 2027);
        await ExistingStaffRequest(db, other, "570-0188", rooms: 1);

        await HandlerFor(db).HandleAsync(Email(ModificationSubject, html: ModificationHtml()), default);

        Assert.Equal(ImportOutcome.OriginalNotFound, (await OnlyLogEntry(db)).Outcome);
    }

    [Fact]
    public async Task An_unreadable_rooms_table_is_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db);
        await ExistingStaffRequest(db, dr, "570-0312", rooms: 5);

        await HandlerFor(db).HandleAsync(Email(CancellationSubject, CancellationText(rooms: 1).Replace("09/22/2026", string.Empty)), default);

        var log = await db.ImportLog.AsNoTracking().SingleAsync();
        Assert.Equal(ImportOutcome.Rejected, log.Outcome);
        Assert.Contains("could not be read", log.Message);
    }

    [Fact]
    public async Task A_cancellation_with_no_rooms_listed_is_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = ImportReadyDr(db);
        await ExistingStaffRequest(db, dr, "570-0312", rooms: 5);

        await HandlerFor(db).HandleAsync(Email(CancellationSubject, CancellationText(rooms: 0)), default);

        var log = await db.ImportLog.AsNoTracking().SingleAsync();
        Assert.Equal(ImportOutcome.Rejected, log.Outcome);
        Assert.Contains("lists no rooms", log.Message);
    }

    [Fact]
    public async Task A_modification_without_an_original_number_is_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        ImportReadyDr(db);

        await HandlerFor(db).HandleAsync(Email(ModificationSubject, html: ModificationHtml().Replace("<p>Original Lodging Request Number:570-0188</p>", string.Empty)), default);

        var log = await OnlyLogEntry(db);
        Assert.Equal(ImportOutcome.Rejected, log.Outcome);
        Assert.Contains("Original Lodging Request Number", log.Message);
    }

    [Fact]
    public async Task Every_logged_email_records_who_sent_it_and_when_it_arrived()
    {
        await using var db = TestDbContextFactory.Create();

        await HandlerFor(db).HandleAsync(Email(RequestSubject, RequestText(), messageId: "<abc@example.org>"), default);

        var log = await OnlyLogEntry(db);
        Assert.Equal("<abc@example.org>", log.MessageId);
        Assert.Equal("pat.example@example.org", log.FromAddress);
        Assert.Equal(new DateTime(2026, 9, 10, 14, 0, 0, DateTimeKind.Utc), log.ReceivedAtUtc);
        Assert.True(log.ProcessedAtUtc >= log.ReceivedAtUtc);
    }
}
