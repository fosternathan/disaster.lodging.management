using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Services;

namespace LodgingOps.Tests;

public class LodgingRequestServiceTests
{
    [Fact]
    public async Task Extension_saves_next_contract_version_and_generated_description()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = new DisasterResponse { Id = 1, Name = "Test DR", DrNumber = 123, FiscalYear = 2026 };
        var hotel = new Hotel { Id = 1, Name = "Test Hotel" };
        var contract = new Contract
        {
            Id = 1,
            ContractId = 7,
            Version = 0,
            DisasterResponseId = 1,
            DisasterResponse = dr,
            HotelId = 1,
            Hotel = hotel,
            ReservationType = ReservationType.Client,
            StartDate = new DateOnly(2026, 11, 1),
            EndDate = new DateOnly(2026, 11, 5),
            SingleRoomCount = 3,
            Status = ContractStatus.Executed,
        };
        var request = new LodgingRequest
        {
            Id = 1,
            RequestId = "123-26C-Test-01",
            DisasterResponseId = 1,
            DisasterResponse = dr,
            ContractId = 1,
            Contract = contract,
            RequestorEmail = "test@example.org",
            RequestDate = new DateOnly(2026, 11, 1),
        };
        db.AddRange(dr, hotel, contract, request);
        await db.SaveChangesAsync();

        var service = new LodgingRequestService(db, new RequestIdGenerator(db));
        var result = await service.CreateCancellationOrExtensionAsync(new CreateCancellationOrExtensionDto(
            1, LodgingRequestActionType.Extension, null, new DateOnly(2026, 11, 7),
            1, 0, "Guest count reduced"), default);

        var amended = Assert.Single(db.Contracts.Where(c => c.Version == 1));
        Assert.Equal(3, amended.SingleRoomCount); // contract room types are not changed by a request
        Assert.Equal(new DateOnly(2026, 11, 7), amended.EndDate);
        Assert.Equal("Extension; 1 room(s) cancelled", amended.ChangeDescription);
        Assert.Equal(1, result.Amendment!.Version);
        Assert.Equal(LodgingRequestActionType.Extension, result.NewRequest.ActionType);
    }

    [Fact]
    public async Task Extension_accepts_more_rooms_than_the_request_has()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = new DisasterResponse { Id = 1, Name = "Test DR", DrNumber = 123, FiscalYear = 2026 };
        db.DisasterResponses.Add(dr);
        db.LodgingRequests.Add(new LodgingRequest
        {
            Id = 1,
            RequestId = "123-26-0001",
            DisasterResponseId = 1,
            DisasterResponse = dr,
            RequestorEmail = "test@example.org",
            RequestDate = new DateOnly(2026, 11, 1),
        });
        await db.SaveChangesAsync();

        var service = new LodgingRequestService(db, new RequestIdGenerator(db));
        var (newRequest, _) = await service.CreateCancellationOrExtensionAsync(new CreateCancellationOrExtensionDto(
                1, LodgingRequestActionType.Extension, null, null, 5, 0, string.Empty), default);

        Assert.Equal(5, newRequest.NumberOfRooms);
    }
}
