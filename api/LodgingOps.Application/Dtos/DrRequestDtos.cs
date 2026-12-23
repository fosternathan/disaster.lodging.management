using System.ComponentModel.DataAnnotations;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Dtos;

/// <summary>Upper bounds for what a DR user may submit (checked before anything reaches the database).</summary>
public static class DrInputLimits
{
    public const int ShortText = 255;
    public const int ReasonText = 4000;
    public const int NotesText = 20_000;
    public const int MaxRooms = 100;
    public const int MaxPeople = 100;
    public const int MaxStayDays = 365;
}

/// <summary>A Disaster Response a DR user is assigned to, with which kinds of request it accepts.</summary>
public record DrDisasterResponseDto(int Id, string DroNumber, string Name, bool AllowStaffRequests, bool AllowClientRequests);

/// <summary>The minimum a DR user needs to pick an existing client (no case or contact details).</summary>
public record DrClientOptionDto(int Id, string FirstName, string LastName);

/// <summary>A Head of Household entered by the DR user because they are not yet on the DR.</summary>
public record DrNewClientDto(
    [property: StringLength(DrInputLimits.ShortText)] string FirstName,
    [property: StringLength(DrInputLimits.ShortText)] string LastName,
    [property: StringLength(DrInputLimits.ShortText)] string? RcCareCaseNumber,
    [property: Range(0, DrInputLimits.MaxPeople)] int NumberOfPeople,
    [property: Range(0, DrInputLimits.MaxPeople)] int NumberOfPets,
    [property: StringLength(DrInputLimits.ShortText)] string? PetTypes,
    [property: Range(0, DrInputLimits.MaxPeople)] int NumberOfVehicles);

public record DrRequestIntakeDto(
    [property: StringLength(DrInputLimits.ShortText)] string? SubmitterName,
    [property: StringLength(DrInputLimits.ShortText)] string? SubmitterPhone,
    bool? IsNewClient,
    [property: StringLength(DrInputLimits.ShortText)] string? CurrentLocation,
    [property: StringLength(DrInputLimits.ShortText)] string? CurrentRoomNumber,
    [property: StringLength(DrInputLimits.ShortText)] string? DesiredLocation,
    DateOnly? EventDate,
    [property: StringLength(DrInputLimits.ReasonText)] string? EventReason,
    [property: Range(0, DrInputLimits.MaxStayDays)] int? ExtensionDays,
    [property: StringLength(DrInputLimits.ReasonText)] string? MultiRoomReason,
    [property: StringLength(DrInputLimits.ReasonText)] string? MultiRoomSupportingReason,
    [property: StringLength(DrInputLimits.ReasonText)] string? ResponderNames,
    [property: StringLength(DrInputLimits.ShortText)] string? GroupActivity,
    [property: StringLength(DrInputLimits.ShortText)] string? NewWorkLocation,
    [property: StringLength(DrInputLimits.ShortText)] string? NightsOrCheckOut,
    [property: StringLength(DrInputLimits.ShortText)] string? SleptLastNight,
    bool? NightShift,
    bool? AirTravel,
    [property: StringLength(DrInputLimits.ShortText)] string? Airport,
    [property: StringLength(DrInputLimits.ShortText)] string? FlightDeparture);

/// <summary>What a DR user submits. The requestor, status and Request Id are set by the server.</summary>
public record SubmitDrRequestDto(
    int DisasterResponseId,
    bool IsStaff,
    [property: StringLength(DrInputLimits.ShortText)] string ActionType,
    int? ClientId,
    DrNewClientDto? NewClient,
    DateOnly RequestDate,
    [property: Range(0, DrInputLimits.MaxRooms)] int NumberOfRooms,
    bool NeedsAdaRoom,
    [property: Range(0, DrInputLimits.MaxStayDays)] int LengthOfStayDays,
    [property: StringLength(DrInputLimits.NotesText)] string? Notes,
    DrRequestIntakeDto Intake,
    [property: Range(0, DrInputLimits.MaxRooms)] int StaffConferenceRoomsNeeded = 0);

/// <summary>A submission as a DR user sees it: its status, the details they entered, and the assigned hotel once staff set one.</summary>
public record DrRequestDto(
    int Id,
    string RequestId,
    int DisasterResponseId,
    string? DisasterResponseName,
    bool IsStaff,
    string? ClientName,
    string ActionType,
    string Status,
    DateOnly RequestDate,
    int NumberOfRooms,
    bool NeedsAdaRoom,
    int LengthOfStayDays,
    string? Notes,
    string? HotelName,
    string SubmittedBy,
    DateTime SubmittedAtUtc,
    DrRequestIntakeDto? Intake);
