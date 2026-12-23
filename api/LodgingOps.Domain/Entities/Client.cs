using LodgingOps.Domain.Common;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// An individual client (lodger) tied to a Disaster Response. Staff room
/// requests are managed in aggregate by the DR, not as a Client row — the
/// legacy app's "Staff" ClientType was never actually used by its own UI.
/// </summary>
public class Client : AuditableEntity
{
    /// <summary>Optimistic-concurrency token: a save fails when the row changed since the editor read it (see ConcurrencyTokens).</summary>
    public byte[] RowVersion { get; set; } = [];
    /// <summary>Deleted from the app but kept, so an admin can view and restore it. Hidden records are left out of every screen and list.</summary>
    public bool IsHidden { get; set; }
    public DateTime? HiddenAtUtc { get; set; }
    public string? HiddenBy { get; set; }

    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }

    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;

    public ClientStatus Status { get; set; } = ClientStatus.New;
    public string? Notes { get; set; }

    public DateOnly? CheckInDate { get; set; }
    public DateOnly? CheckOutDate { get; set; }
    public DateOnly? LockoutDate { get; set; }
    public string? LockoutReason { get; set; }

    public string? RoomNumber { get; set; }
    public int NumberOfPeople { get; set; }
    public int NumberOfVehicles { get; set; }
    public int NumberOfPets { get; set; }

    /// <summary>Comma-joined PetType values, matching the legacy multi-select pattern.</summary>
    public string? PetTypes { get; set; }

    /// <summary>Free-text pet description, used when "Other" is among PetTypes.</summary>
    public string? OtherPetType { get; set; }

    public string? CurrentLocation { get; set; }
    public string? RcCareCaseNumber { get; set; }
    public bool NeedsAdaRoom { get; set; }
    public int LengthOfStayDays { get; set; } = 1;
    public int NumberOfRooms { get; set; } = 1;

    public List<LodgingRequest> LodgingRequests { get; set; } = [];
}
