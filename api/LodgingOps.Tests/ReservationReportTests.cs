using System.Net;
using System.Text;
using System.Text.Json;
using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class ReservationReportTests
{
    private sealed class FakeStorage : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult($"{contractId}/{fileName}");
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class FakeEmailSender : IEmailSender
    {
        public bool Fail { get; init; }
        public string? From { get; private set; }
        public IReadOnlyList<string> To { get; private set; } = [];
        public string? Subject { get; private set; }
        public string? Body { get; private set; }
        public string? AttachmentName { get; private set; }
        public byte[]? Attachment { get; private set; }
        public int Calls { get; private set; }

        public Task SendAsync(string from, IReadOnlyList<string> to, string subject, string body, string attachmentName, string attachmentContentType, byte[] attachment, CancellationToken ct)
        {
            Calls++;
            if (Fail) throw new InvalidOperationException("boom");
            (From, To, Subject, Body, AttachmentName, Attachment) = (from, to, subject, body, attachmentName, attachment);
            return Task.CompletedTask;
        }
    }

    private static ContractsController Controller(ApplicationDbContext db, AppRole role = AppRole.FullAccess, FakeEmailSender? email = null) =>
        ContractsControllerFactory.Create(db, new TestCurrentUser(role), new FakeStorage(), email);

    private static IFormFile Pdf(string content = "%PDF-1.4 test") =>
        new FormFile(new MemoryStream(Encoding.UTF8.GetBytes(content)), 0, content.Length, "file", "report.pdf") { Headers = new HeaderDictionary(), ContentType = "application/pdf" };

    private static void SetSetting(ApplicationDbContext db, string key, string value)
    {
        db.AppSettings.Add(new AppSetting { Key = key, Value = value });
        db.SaveChanges();
    }

    private static (ApplicationDbContext db, Contract contract) SeededContract()
    {
        var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, drNumber: 789, fiscalYear: 2026, name: "Hurricane Test");
        var hotel = Seed.Hotel(db);
        hotel.AddressLine1 = "1 Main St";
        hotel.City = "Tampa";
        hotel.StateCode = "FL";
        hotel.ZipCode = "33602";
        var contract = Seed.Contract(db, dr, hotel, contractId: 12, version: 2, singleRooms: 4, doubleRooms: 2,
            start: new DateOnly(2026, 11, 1), end: new DateOnly(2026, 11, 6));
        contract.SingleRoomRate = 99m;
        contract.DoubleRoomRate = 120m;
        contract.CancellationPolicy = CancellationPolicy.Hours72;
        db.SaveChanges();
        return (db, contract);
    }

    [Fact]
    public async Task Report_describes_the_contract_hotel_and_totals()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        var dr = db.DisasterResponses.Single();
        Seed.LodgingRequest(db, dr, "789-26C-Smith-02", contract: contract);
        Seed.LodgingRequest(db, dr, "789-26C-Smith-01", contract: contract);

        var report = ValueOf(await Controller(db).GetReservationReport(contract.Id, default));

        Assert.Equal(12, report.ContractId);
        Assert.Equal(2, report.Version);
        Assert.Equal("789-26", report.DroNumber);
        Assert.Equal("Hurricane Test", report.DisasterResponseName);
        Assert.Equal(5, report.Nights);
        Assert.Equal(["789-26C-Smith-01", "789-26C-Smith-02"], report.RequestIds);
        var line = Assert.Single(report.Hotels);
        Assert.Equal("Test Hotel", line.HotelName);
        Assert.Equal("Tampa", line.City);
        Assert.Equal((4, 2), (line.Singles, line.Doubles));
        Assert.Equal((99m, 120m), (line.SingleRate, line.DoubleRate));
        Assert.Equal(CancellationPolicy.Hours72, line.CancellationPolicy);
        Assert.Equal(new LodgingOps.Application.Dtos.ReservationReportTotalsDto(4, 2, 0, 0), report.Totals);
    }

    [Fact]
    public async Task Report_line_carries_the_contracts_confirmation_number()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        contract.ConfirmationNumber = "CONF-1";
        contract.DirectBillPoNumber = "PO-9";
        db.SaveChanges();

        var report = ValueOf(await Controller(db).GetReservationReport(contract.Id, default));

        Assert.Equal("CONF-1", Assert.Single(report.Hotels).ConfirmationNumber);
    }

    [Fact]
    public async Task Report_shows_a_staff_requests_VCN_with_its_request_id()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        var dr = db.DisasterResponses.Single();
        var staff = Seed.LodgingRequest(db, dr, "789-26-0001", contract: contract);
        staff.StaffRequestNumber = " VCN-5501 ";
        Seed.LodgingRequest(db, dr, "789-26C-Smith-01", contract: contract);                       // no VCN: shown as just the request id
        var blank = Seed.LodgingRequest(db, dr, "789-26C-Jones-01", contract: contract);
        blank.StaffRequestNumber = "  ";                                                          // blank VCN is ignored
        db.SaveChanges();

        var report = ValueOf(await Controller(db).GetReservationReport(contract.Id, default));

        Assert.Equal(["789-26-0001:VCN-5501", "789-26C-Jones-01", "789-26C-Smith-01"], report.RequestIds);
    }

    [Fact]
    public async Task Report_covers_only_the_contract_passed_in_even_when_the_dr_has_other_contracts()
    {
        var (db, contract) = SeededContract();                       // contract 12 v2 at "Test Hotel"
        await using var _ = db;
        var dr = db.DisasterResponses.Single();
        var inn = Seed.Hotel(db, "Bayview Inn");
        var otherDr = Seed.DisasterResponse(db, drNumber: 790, fiscalYear: 2026, name: "Other");

        Seed.Contract(db, dr, contract.Hotel!, contractId: 12, version: 1, singleRooms: 9);   // earlier version of the same contract
        var move = Seed.Contract(db, dr, inn, contractId: 13, version: 0, singleRooms: 3,     // hotel move: a different contract on the same DR
            start: new DateOnly(2026, 11, 6), end: new DateOnly(2026, 11, 20));
        Seed.Contract(db, otherDr, inn, contractId: 15, version: 0, singleRooms: 5);          // another DR
        Seed.LodgingRequest(db, dr, "789-26C-Smith-01", contract: contract);
        Seed.LodgingRequest(db, dr, "789-26C-Jones-01", contract: move);

        var report = ValueOf(await Controller(db).GetReservationReport(contract.Id, default));

        var line = Assert.Single(report.Hotels);
        Assert.Equal("Test Hotel", line.HotelName);
        Assert.Equal((12, 2), (report.ContractId, report.Version));
        Assert.Equal(new LodgingOps.Application.Dtos.ReservationReportTotalsDto(4, 2, 0, 0), report.Totals);
        Assert.Equal(5, report.Nights);
        Assert.Equal(["789-26C-Smith-01"], report.RequestIds);

        var moveReport = ValueOf(await Controller(db).GetReservationReport(move.Id, default));
        Assert.Equal("Bayview Inn", Assert.Single(moveReport.Hotels).HotelName);
        Assert.Equal(["789-26C-Jones-01"], moveReport.RequestIds);
    }

    [Fact]
    public async Task Report_for_a_missing_contract_is_not_found()
    {
        await using var db = TestDbContextFactory.Create();

        Assert.Equal(404, StatusOf(await Controller(db).GetReservationReport(999, default)));
    }

    [Fact]
    public async Task Viewers_can_see_the_report()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;

        Assert.Equal(200, StatusOf(await Controller(db, AppRole.Viewer).GetReservationReport(contract.Id, default)));
    }

    [Fact]
    public async Task Email_sends_the_pdf_to_the_configured_recipients()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        SetSetting(db, AppSettingKeys.DrResEmailTo, "a@example.org; b@example.org");
        SetSetting(db, AppSettingKeys.EmailFrom, "lodging@example.org");
        var email = new FakeEmailSender();

        var result = await Controller(db, email: email).EmailReservationReport(contract.Id, Pdf(), default);

        Assert.Equal(204, StatusOf(result));
        Assert.Equal("lodging@example.org", email.From);
        Assert.Equal(["a@example.org", "b@example.org"], email.To);
        Assert.Equal("Lodging Reservation Report for DR - 789-26", email.Subject);
        Assert.Contains("789-26 Hurricane Test", email.Body);
        Assert.Equal("Reservation_789-26.pdf", email.AttachmentName);
        Assert.Equal("%PDF-1.4 test", Encoding.UTF8.GetString(email.Attachment!));
    }

    private static LodgingRequest Request(ApplicationDbContext db, Contract contract, string requestId, int staffRooms = 0, int? clientRooms = null, int assigned = 0,
        string actionType = LodgingRequestActionType.New, string status = LodgingRequestStatus.InProgress)
    {
        var dr = db.DisasterResponses.Single();
        var request = Seed.LodgingRequest(db, dr, requestId, contract: contract);
        request.ClientId = clientRooms is null ? null : Seed.Client(db, dr).Id;
        request.StaffRoomsNeeded = staffRooms;
        request.NumberOfRooms = clientRooms ?? staffRooms;
        request.NumberSingleRoomsAssigned = assigned;
        request.ActionType = actionType;
        request.Status = status;
        db.SaveChanges();
        return request;
    }

    private static async Task EmailReport(ApplicationDbContext db, Contract contract, FakeEmailSender email)
    {
        SetSetting(db, AppSettingKeys.DrResEmailTo, "a@example.org");
        SetSetting(db, AppSettingKeys.EmailFrom, "lodging@example.org");
        await Controller(db, email: email).EmailReservationReport(contract.Id, Pdf(), default);
    }

    private static string StatusNow(ApplicationDbContext db, LodgingRequest request) =>
        db.LodgingRequests.AsNoTracking().Single(l => l.Id == request.Id).Status;

    [Fact]
    public async Task Email_completes_staff_requests_from_the_contract_rooms_oldest_first()
    {
        var (db, contract) = SeededContract(); // 4 single and 2 double rooms
        await using var _ = db;
        var holding = Request(db, contract, "789-26-0001", staffRooms: 2, status: LodgingRequestStatus.Completed);
        var first = Request(db, contract, "789-26-0002", staffRooms: 4);
        var second = Request(db, contract, "789-26-0003", staffRooms: 1);

        await EmailReport(db, contract, new FakeEmailSender());

        Assert.Equal(LodgingRequestStatus.Completed, StatusNow(db, holding));
        Assert.Equal(LodgingRequestStatus.Completed, StatusNow(db, first));
        Assert.Equal(LodgingRequestStatus.InProgress, StatusNow(db, second)); // the rooms are all taken
    }

    [Fact]
    public async Task Email_does_not_complete_a_staff_request_the_contract_cannot_cover_or_a_cancelled_one()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        var cancelled = Request(db, contract, "789-26-0001", staffRooms: 1, status: LodgingRequestStatus.Cancelled);
        var tooBig = Request(db, contract, "789-26-0002", staffRooms: 7);

        await EmailReport(db, contract, new FakeEmailSender());

        Assert.Equal(LodgingRequestStatus.Cancelled, StatusNow(db, cancelled));
        Assert.Equal(LodgingRequestStatus.InProgress, StatusNow(db, tooBig));
    }

    [Fact]
    public async Task Email_completes_client_requests_by_assigned_rooms_and_other_request_types_at_once()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        var covered = Request(db, contract, "789-26C-Smith-01", clientRooms: 2, assigned: 2);
        var partly = Request(db, contract, "789-26C-Jones-01", clientRooms: 2, assigned: 1);
        var cancellation = Request(db, contract, "789-26C-Smith-01-A1", clientRooms: 1, actionType: LodgingRequestActionType.Cancellation, status: LodgingRequestStatus.New);

        await EmailReport(db, contract, new FakeEmailSender());

        Assert.Equal(LodgingRequestStatus.Completed, StatusNow(db, covered));
        Assert.Equal(LodgingRequestStatus.InProgress, StatusNow(db, partly));
        Assert.Equal(LodgingRequestStatus.Completed, StatusNow(db, cancellation));
    }

    [Fact]
    public async Task A_report_that_cannot_be_sent_completes_nothing()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        var request = Request(db, contract, "789-26-0001", staffRooms: 2);

        await EmailReport(db, contract, new FakeEmailSender { Fail = true });

        Assert.Equal(LodgingRequestStatus.InProgress, StatusNow(db, request));
    }

    [Fact]
    public async Task Email_requires_a_recipient_setting()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        SetSetting(db, AppSettingKeys.EmailFrom, "lodging@example.org");
        var email = new FakeEmailSender();

        var result = await Controller(db, email: email).EmailReservationReport(contract.Id, Pdf(), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal("Send to for DR Emails has not been set.", MessageOf(result));
        Assert.Equal(0, email.Calls);
    }

    [Fact]
    public async Task Email_requires_a_from_mailbox_setting()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        SetSetting(db, AppSettingKeys.DrResEmailTo, "a@example.org");

        var result = await Controller(db, email: new FakeEmailSender()).EmailReservationReport(contract.Id, Pdf(), default);

        Assert.Equal(400, StatusOf(result));
    }

    [Fact]
    public async Task Email_is_for_editors_only_and_needs_a_file()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        var email = new FakeEmailSender();

        await PolicyAssert.Forbids(AppRole.Viewer, typeof(ContractsController), nameof(ContractsController.EmailReservationReport));
        Assert.Equal(400, StatusOf(await Controller(db, email: email).EmailReservationReport(contract.Id, Pdf(""), default)));
        Assert.Equal(404, StatusOf(await Controller(db, email: email).EmailReservationReport(999, Pdf(), default)));
        Assert.Equal(0, email.Calls);
    }

    [Fact]
    public async Task Email_failures_are_reported_as_a_bad_gateway()
    {
        var (db, contract) = SeededContract();
        await using var _ = db;
        SetSetting(db, AppSettingKeys.DrResEmailTo, "a@example.org");
        SetSetting(db, AppSettingKeys.EmailFrom, "lodging@example.org");

        var result = await Controller(db, email: new FakeEmailSender { Fail = true }).EmailReservationReport(contract.Id, Pdf(), default);

        Assert.Equal(502, StatusOf(result));
        Assert.Equal("Unable to send email report.", MessageOf(result));
    }
}
