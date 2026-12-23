using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Dtos;

public record LodgingRequestDto(
    int Id,
    string RequestId,
    int DisasterResponseId,
    string? DisasterResponseName,
    int? ClientId,
    string? ClientDisplayName,
    string RequestorEmail,
    DateOnly RequestDate,
    string ActionType,
    string Status,
    string? Notes,
    int? HotelId,
    string? HotelName,
    int? ContractId,
    int NumberSingleRoomsAssigned,
    int NumberDoubleRoomsAssigned,
    int NumberAdaRoomsAssigned,
    int NumberConferenceRoomsAssigned,
    int NumberOfPeople,
    int NumberOfRooms,
    bool NeedsAdaRoom,
    int LengthOfStayDays,
    string? StaffRequestNumber,
    int StaffRoomsNeeded,
    int StaffAdaRoomsNeeded,
    bool IncludeOnReservationReport,
    DateTime CreatedAtUtc,
    string CreatedBy,
    DateTime ModifiedAtUtc,
    string ModifiedBy,
    string? RowVersion = null,
    string? RequestorName = null,
    int StaffConferenceRoomsNeeded = 0);

/// <summary>
/// ClientId present => Client request; null => Staff aggregate request (per
/// UC-1, same derivation the legacy app used). RequestId is generated
/// server-side, never supplied by the caller.
/// </summary>
public record CreateLodgingRequestDto(
    int DisasterResponseId,
    int? ClientId,
    string RequestorEmail,
    DateOnly RequestDate,
    string? Notes,
    int? HotelId,
    int NumberOfPeople,
    bool NeedsAdaRoom,
    int LengthOfStayDays,
    string? StaffRequestNumber,
    int StaffRoomsNeeded,
    int StaffAdaRoomsNeeded,
    string? ActionType = null,
    string? Status = null,
    bool? IncludeOnReservationReport = null,
    int? NumberOfRooms = null,
    string? RequestId = null,
    string? RequestorName = null,
    int StaffConferenceRoomsNeeded = 0);

/// <summary>The Request Id a new request would get, shown on the New Lodging Request screen once the DR (and client) is chosen.</summary>
public record RequestIdPreviewDto(string RequestId);

public record UpdateLodgingRequestDto(
    string RequestorEmail,
    DateOnly RequestDate,
    string Status,
    string? Notes,
    int? HotelId,
    int? ContractId,
    int NumberSingleRoomsAssigned,
    int NumberDoubleRoomsAssigned,
    int NumberAdaRoomsAssigned,
    int NumberOfPeople,
    bool NeedsAdaRoom,
    int LengthOfStayDays,
    int StaffRoomsNeeded,
    int StaffAdaRoomsNeeded,
    string? ActionType = null,
    int? ClientId = null,
    bool? IsStaff = null,
    int? DisasterResponseId = null,
    string? StaffRequestNumber = null,
    bool? IncludeOnReservationReport = null,
    int? NumberOfRooms = null,
    string? RequestId = null,
    int? NumberConferenceRoomsAssigned = null,
    string? RowVersion = null,
    // Null leaves the saved name alone; blank clears it.
    string? RequestorName = null,
    // Null leaves the saved count alone.
    int? StaffConferenceRoomsNeeded = null);

/// <summary>
/// UC-9 (Cancel) / UC-10 (Extend): creates a Cancellation or Extension
/// LodgingRequest tied to an existing one, and — if that existing request's
/// rooms/dates are already covered by an executed Contract — a
/// ContractAmendment against that Contract (RFP 5.5).
/// </summary>
public record CreateCancellationOrExtensionDto(
    int ExistingLodgingRequestId,
    string ActionType, // Cancellation or Extension
    DateOnly? NewCheckInDate,
    DateOnly? NewCheckOutDate,
    // Rooms being cancelled, in the original request's own terms: client requests are one
    // client per room (RoomsToCancel staff requests use RoomsToCancel + AdaRoomsToCancel +
    // ConferenceRoomsToCancel. Cannot exceed what the original request had.
    int RoomsToCancel,
    int AdaRoomsToCancel,
    // Free-form note stored on the new request. The Contract's change description is generated.
    string? Notes,
    DateOnly? EffectiveDate = null,
    int ConferenceRoomsToCancel = 0,
    AmendmentEditsDto? Edits = null);

/// <summary>What the user changed on the unsaved Cancel / Extend request before saving it.</summary>
public record AmendmentEditsDto(
    string RequestId, string RequestorEmail, string? RequestorName, DateOnly RequestDate, int LengthOfStayDays, string Status, string? Notes,
    int NumberOfRooms, int StaffRoomsNeeded, int StaffAdaRoomsNeeded, int StaffConferenceRoomsNeeded, string? StaffRequestNumber);
