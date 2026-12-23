using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Dtos;

// Earliest Lodging Request's RequestId for this client is carried as InitialLodgingRequestId (legacy grid's "Initial Request Id" column).
public record ClientDto(
    int Id,
    int DisasterResponseId,
    string? DisasterResponseName,
    string? InitialLodgingRequestId,
    string FirstName,
    string LastName,
    ClientStatus Status,
    string? Notes,
    DateOnly? CheckInDate,
    DateOnly? CheckOutDate,
    DateOnly? LockoutDate,
    string? LockoutReason,
    string? RoomNumber,
    int NumberOfPeople,
    int NumberOfVehicles,
    int NumberOfPets,
    string? PetTypes,
    string? OtherPetType,
    string? CurrentLocation,
    string? RcCareCaseNumber,
    bool NeedsAdaRoom,
    int LengthOfStayDays,
    int NumberOfRooms,
    DateTime CreatedAtUtc,
    string CreatedBy,
    DateTime ModifiedAtUtc,
    string ModifiedBy,
    string? RowVersion = null);

public record UpsertClientDto(
    int DisasterResponseId,
    string FirstName,
    string LastName,
    string? Notes,
    DateOnly? CheckInDate,
    DateOnly? CheckOutDate,
    DateOnly? LockoutDate,
    string? LockoutReason,
    string? RoomNumber,
    int NumberOfPeople,
    int NumberOfVehicles,
    int NumberOfPets,
    string? PetTypes,
    string? OtherPetType,
    string? CurrentLocation,
    string? RcCareCaseNumber,
    bool NeedsAdaRoom,
    int LengthOfStayDays,
    int NumberOfRooms,
    string? RowVersion = null);

/// <summary>One change to a Client's room number, taken from the audit log (the initial assignment has no OldValue).</summary>
public record RoomNumberHistoryDto(long Id, string? OldValue, string? NewValue, string ChangeType, string ChangedBy, DateTime ChangedAtUtc);
