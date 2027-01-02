using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

/// <summary>Signed dates, duplicate, document and link visibility, record history and staff conference rooms.</summary>
public class ContractActionTests
{
    private sealed class NoStorage : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult(fileName);
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    private static ContractsController Controller(ApplicationDbContext db) =>
        ContractsControllerFactory.Create(db, new TestCurrentUser(), new NoStorage());

    [Fact]
    public async Task Marking_signed_makes_the_contract_executed_and_unmarking_returns_it_to_draft()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var dates = new ContractSignedDatesDto(new DateOnly(2026, 11, 2), new DateOnly(2026, 11, 3));

        var signed = ValueOf(await Controller(db).MarkSigned(contract.Id, dates, default));
        Assert.Equal((ContractStatus.Executed, dates.HotelSignedDate, dates.RedCrossSignedDate), (signed.Status, signed.HotelSignedDate, signed.RedCrossSignedDate));

        var unsigned = ValueOf(await Controller(db).MarkNotSigned(contract.Id, default));
        Assert.Equal((ContractStatus.Draft, null, null), (unsigned.Status, unsigned.HotelSignedDate, unsigned.RedCrossSignedDate));
    }

    [Fact]
    public async Task Signed_dates_cannot_be_in_the_future_or_on_a_voided_contract()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var open = Seed.Contract(db, dr, hotel);
        var voided = Seed.Contract(db, dr, hotel, contractId: 2, status: ContractStatus.Voided);
        var future = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(10);
        var past = new DateOnly(2026, 1, 1);

        Assert.Equal(400, StatusOf(await Controller(db).MarkSigned(open.Id, new ContractSignedDatesDto(past, future), default)));
        Assert.Equal(400, StatusOf(await Controller(db).MarkSigned(voided.Id, new ContractSignedDatesDto(past, past), default)));
    }

    [Fact]
    public async Task Duplicate_starts_a_new_version_closes_the_old_one_and_moves_its_requests()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), contractId: 7);
        var request = Seed.LodgingRequest(db, dr, "123-26-0001", contract: contract);

        var next = ValueOf(await Controller(db).Duplicate(contract.Id, new DuplicateContractDto(new DateOnly(2026, 11, 3)), default));

        Assert.Equal((7, 1, new DateOnly(2026, 11, 3), new DateOnly(2026, 11, 5), 3), (next.ContractId, next.Version, next.StartDate, next.EndDate, next.SingleRoomCount));
        Assert.Equal(new DateOnly(2026, 11, 3), (await db.Contracts.SingleAsync(c => c.Id == contract.Id)).EndDate);
        Assert.Equal(next.Id, (await db.LodgingRequests.SingleAsync(l => l.Id == request.Id)).ContractId);
        // The old version is no longer the latest, and a start outside its dates is refused.
        Assert.Equal(400, StatusOf(await Controller(db).Duplicate(contract.Id, new DuplicateContractDto(new DateOnly(2026, 11, 2)), default)));
        Assert.Equal(400, StatusOf(await Controller(db).Duplicate(next.Id, new DuplicateContractDto(new DateOnly(2026, 12, 1)), default)));
    }

    [Fact]
    public async Task Saved_documents_and_links_can_be_switched_to_admin_only()
    {
        await using var db = TestDbContextFactory.Create();
        var contract = Seed.Contract(db, Seed.DisasterResponse(db), Seed.Hotel(db));
        var document = new ContractDocument { ContractId = contract.Id, FileName = "a.pdf", ContentType = "application/pdf", StoragePath = "1/a.pdf" };
        var link = new ContractLink { ContractId = contract.Id, Name = "Folio", Url = "https://example.org" };
        db.AddRange(document, link);
        await db.SaveChangesAsync();

        Assert.True(ValueOf(await Controller(db).SetDocumentAdminOnly(contract.Id, document.Id, new SetAdminOnlyDto(true), default)).AdminOnly);
        Assert.True(ValueOf(await Controller(db).SetLinkAdminOnly(contract.Id, link.Id, new SetAdminOnlyDto(true), default)).AdminOnly);
        Assert.Equal(404, StatusOf(await Controller(db).SetLinkAdminOnly(contract.Id + 1, link.Id, new SetAdminOnlyDto(false), default)));
    }

    [Fact]
    public async Task Record_history_returns_one_records_changes_and_hides_deleted_records()
    {
        await using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db);
        Seed.Hotel(db, "Another");
        hotel.City = "Tampa";
        await db.SaveChangesAsync();
        var controller = new RecordHistoryController(db);

        var history = ValueOf(await controller.Get("hotel", hotel.Id, default));
        Assert.All(history, e => Assert.Equal(("Hotel", hotel.Id), (e.EntityName, e.EntityId)));
        Assert.Contains(history, e => e.FieldName == nameof(Hotel.City) && e.NewValue == "Tampa");
        Assert.Equal(404, StatusOf(await controller.Get("contract", hotel.Id, default)));

        hotel.IsHidden = true;
        await db.SaveChangesAsync();
        Assert.Equal(404, StatusOf(await controller.Get("hotel", hotel.Id, default)));
    }

    [Fact]
    public async Task Record_history_of_a_contract_or_disaster_response_is_that_records_own()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var contract = Seed.Contract(db, dr, hotel, contractId: 7);
        Seed.Contract(db, dr, hotel, contractId: 8);
        contract.Notes = "Late arrival";
        dr.Name = "Renamed";
        await db.SaveChangesAsync();
        var controller = new RecordHistoryController(db);

        var contractHistory = ValueOf(await controller.GetContract(contract.Id, default));
        Assert.All(contractHistory, e => Assert.Equal(("Contract", contract.Id), (e.EntityName, e.EntityId)));
        Assert.Contains(contractHistory, e => e.ChangeType == "Modified" && e.NewValue == "Late arrival");
        var drHistory = ValueOf(await controller.GetDisasterResponse(dr.Id, default));
        Assert.All(drHistory, e => Assert.Equal(("DisasterResponse", dr.Id), (e.EntityName, e.EntityId)));
        Assert.Contains(drHistory, e => e.ChangeType == "Modified" && e.NewValue == "Renamed");

        Assert.Equal(404, StatusOf(await controller.GetDisasterResponse(dr.Id + 100, default)));
        contract.IsHidden = true;
        await db.SaveChangesAsync();
        Assert.Equal(404, StatusOf(await controller.GetContract(contract.Id, default)));
    }

    [Theory]
    [InlineData(nameof(RecordHistoryController.GetContract))]
    [InlineData(nameof(RecordHistoryController.GetDisasterResponse))]
    public async Task Contract_and_disaster_response_history_is_admin_only(string action)
    {
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(RecordHistoryController), action);
        await PolicyAssert.Forbids(AppRole.Viewer, typeof(RecordHistoryController), action);
    }

    [Theory]
    [InlineData(1, 1, true)]
    [InlineData(1, 0, false)]
    [InlineData(0, 1, true)]
    [InlineData(0, 2, false)]
    public void A_new_staff_request_needs_its_conference_rooms_covered_too(int sleeping, int conferenceOnContract, bool completed)
    {
        var request = new LodgingRequest
        {
            Id = 1,
            ActionType = LodgingRequestActionType.New,
            Status = LodgingRequestStatus.InProgress,
            StaffRoomsNeeded = sleeping,
            StaffConferenceRoomsNeeded = conferenceOnContract == 2 ? 3 : 1,
        };
        var contract = new Contract { SingleRoomCount = 1, ConferenceRoomCount = conferenceOnContract };

        Assert.Equal(completed, ReservationFulfilment.Complete(contract, [request]).Count == 1);
    }
}
