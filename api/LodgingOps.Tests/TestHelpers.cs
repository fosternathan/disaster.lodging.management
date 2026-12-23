using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Infrastructure;

namespace LodgingOps.Tests;

/// <summary>Reads status codes and payloads out of controller results without an HTTP pipeline.</summary>
internal static class Results
{
    public static int? StatusOf(IActionResult result) => result switch
    {
        IStatusCodeActionResult s => s.StatusCode,
        _ => null,
    };

    public static int? StatusOf<T>(ActionResult<T> result) =>
        result.Result is null ? 200 : StatusOf(result.Result);

    /// <summary>The returned DTO, whether it came back as a bare value, Ok(...) or CreatedAtAction(...).</summary>
    public static T ValueOf<T>(ActionResult<T> result) => result.Value ?? result.Result switch
    {
        ObjectResult { Value: T value } => value,
        _ => throw new Xunit.Sdk.XunitException($"Expected a {typeof(T).Name} payload but got {result.Result?.GetType().Name ?? "null"}."),
    };

    /// <summary>The message passed to BadRequest("...") / Conflict("...").</summary>
    public static string? MessageOf(IActionResult? result) => (result as ObjectResult)?.Value as string;

    public static string? MessageOf<T>(ActionResult<T> result) => MessageOf(result.Result);
}

/// <summary>Minimal valid entities; override only what a test cares about.</summary>
internal static class Seed
{
    public static DisasterResponse DisasterResponse(ApplicationDbContext db, int drNumber = 123, int fiscalYear = 2026,
        DisasterResponseStatus status = DisasterResponseStatus.Open, string name = "Test DR")
    {
        var dr = new DisasterResponse { Name = name, DrNumber = drNumber, FiscalYear = fiscalYear, Status = status };
        db.DisasterResponses.Add(dr);
        db.SaveChangesAsync().GetAwaiter().GetResult(); // async path: stamps + audit run as in production
        return dr;
    }

    public static Hotel Hotel(ApplicationDbContext db, string name = "Test Hotel")
    {
        var hotel = new Hotel { Name = name };
        db.Hotels.Add(hotel);
        db.SaveChangesAsync().GetAwaiter().GetResult(); // async path: stamps + audit run as in production
        return hotel;
    }

    public static Client Client(ApplicationDbContext db, DisasterResponse dr, string lastName = "Smith", string firstName = "Alex")
    {
        var client = new Client { DisasterResponseId = dr.Id, FirstName = firstName, LastName = lastName, NumberOfPeople = 1, NumberOfRooms = 1 };
        db.Clients.Add(client);
        db.SaveChangesAsync().GetAwaiter().GetResult(); // async path: stamps + audit run as in production
        return client;
    }

    public static LodgingRequest LodgingRequest(ApplicationDbContext db, DisasterResponse dr, string requestId,
        Client? client = null, Contract? contract = null,
        string actionType = LodgingRequestActionType.New, DateOnly? requestDate = null)
    {
        var request = new LodgingRequest
        {
            RequestId = requestId,
            DisasterResponseId = dr.Id,
            ClientId = client?.Id,
            ContractId = contract?.Id,
            RequestorEmail = "requestor@example.org",
            RequestDate = requestDate ?? new DateOnly(2026, 11, 1),
            ActionType = actionType,
        };
        db.LodgingRequests.Add(request);
        db.SaveChangesAsync().GetAwaiter().GetResult(); // async path: stamps + audit run as in production
        return request;
    }

    public static Contract Contract(ApplicationDbContext db, DisasterResponse dr, Hotel hotel, int contractId = 1, int version = 0,
        int singleRooms = 3, int doubleRooms = 0, ContractStatus status = ContractStatus.Draft,
        DateOnly? start = null, DateOnly? end = null)
    {
        var contract = new Contract
        {
            ContractId = contractId,
            Version = version,
            DisasterResponseId = dr.Id,
            HotelId = hotel.Id,
            StartDate = start ?? new DateOnly(2026, 11, 1),
            EndDate = end ?? new DateOnly(2026, 11, 5),
            SingleRoomCount = singleRooms,
            SingleRoomRate = singleRooms > 0 ? 120m : 0m,
            DoubleRoomCount = doubleRooms,
            DoubleRoomRate = doubleRooms > 0 ? 140m : 0m,
            Status = status,
        };
        db.Contracts.Add(contract);
        db.SaveChangesAsync().GetAwaiter().GetResult(); // async path: stamps + audit run as in production
        return contract;
    }
}
