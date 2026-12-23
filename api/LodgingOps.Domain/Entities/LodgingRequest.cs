using LodgingOps.Domain.Common;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// A room request — either for an individual Client or, when ClientId is
/// null, an aggregate staff-room request managed by the DR. RequestId is
/// generated per UC-1 (see IRequestIdGenerator), the same way regardless of
/// intake path (manual, NCS Form import, Volunteer Connection import).
/// </summary>
public class LodgingRequest : AuditableEntity
{
    /// <summary>Deleted from the app but kept, so an admin can view and restore it. Hidden records are left out of every screen and list.</summary>
    public bool IsHidden { get; set; }
    public DateTime? HiddenAtUtc { get; set; }
    public string? HiddenBy { get; set; }
    /// <summary>Generated per UC-1. Globally unique.</summary>
    public string RequestId { get; set; } = string.Empty;

    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }

    /// <summary>Null for a Staff request (managed in aggregate by the DR, not per individual).</summary>
    public int? ClientId { get; set; }
    public Client? Client { get; set; }

    /// <summary>Name of the person who made the request; not necessarily a user of the system. Null on older and imported rows without one.</summary>
    public string? RequestorName { get; set; }
    public string RequestorEmail { get; set; } = string.Empty;
    public DateOnly RequestDate { get; set; }

    public string ActionType { get; set; } = LodgingRequestActionType.New;
    public string Status { get; set; } = LodgingRequestStatus.New;

    public string? Notes { get; set; }

    /// <summary>Hotel sourced for this request (UC-2), before any Contract exists.</summary>
    public int? HotelId { get; set; }
    public Hotel? Hotel { get; set; }

    /// <summary>Contract this request ends up covered by, once one exists.</summary>
    public int? ContractId { get; set; }
    public Contract? Contract { get; set; }

    public int NumberSingleRoomsAssigned { get; set; }
    public int NumberDoubleRoomsAssigned { get; set; }
    public int NumberAdaRoomsAssigned { get; set; }
    public int NumberConferenceRoomsAssigned { get; set; }

    // Number of people, length of stay, pets, vehicles, current location, case
    // number, and check-in/check-out/lockout dates all now live on Client only
    // — a Lodging Request no longer duplicates that party-level data.
    public int NumberOfPeople { get; set; }
    public int NumberOfRooms { get; set; } = 1;
    public bool NeedsAdaRoom { get; set; }

    public int LengthOfStayDays { get; set; } = 1;

    /// <summary>"VCN Number" — set only for Staff requests arriving via the Volunteer Connection import.</summary>
    public string? StaffRequestNumber { get; set; }
    public int StaffRoomsNeeded { get; set; }
    public int StaffAdaRoomsNeeded { get; set; }
    public int StaffConferenceRoomsNeeded { get; set; }

    public bool IncludeOnReservationReport { get; set; } = true;

    /// <summary>Extra detail captured when a DR user submits the request through the in-app form; null for staff-entered requests.</summary>
    public LodgingRequestIntake? Intake { get; set; }

    /// <summary>Other Contracts this request is also attached to, besides <see cref="ContractId"/>.</summary>
    public List<ContractLodgingRequest> AdditionalContracts { get; set; } = [];

    public List<ContractAmendment> ContractAmendments { get; set; } = [];

    /// <summary>Optimistic concurrency token: a save made from an older copy of the row is rejected instead of overwriting newer changes.</summary>
    public byte[] RowVersion { get; set; } = [];
}

/// <summary>The form-specific answers from a DR user's submission (the old NCS / DRO Lodging Change forms).</summary>
public class LodgingRequestIntake
{

    public int Id { get; set; }
    public int LodgingRequestId { get; set; }
    public LodgingRequest? LodgingRequest { get; set; }

    public string? SubmitterName { get; set; }
    public string? SubmitterPhone { get; set; }

    // Client form
    public bool? IsNewClient { get; set; }
    public string? CurrentLocation { get; set; }
    public string? CurrentRoomNumber { get; set; }
    public string? DesiredLocation { get; set; }
    public DateOnly? EventDate { get; set; }
    public string? EventReason { get; set; }
    public int? ExtensionDays { get; set; }
    public string? MultiRoomReason { get; set; }
    public string? MultiRoomSupportingReason { get; set; }

    // Staff (DRO lodging change) form
    public string? ResponderNames { get; set; }
    public string? GroupActivity { get; set; }
    public string? NewWorkLocation { get; set; }
    public string? NightsOrCheckOut { get; set; }
    public string? SleptLastNight { get; set; }
    public bool? NightShift { get; set; }
    public bool? AirTravel { get; set; }
    public string? Airport { get; set; }
    public string? FlightDeparture { get; set; }
}
