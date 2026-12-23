using LodgingOps.Domain.Common;

namespace LodgingOps.Domain.Entities;

/// <summary>The lookup lists admins can manage. Stored as the enum name.</summary>
public enum LookupCategory
{
    PetType,
    PaymentMethod,
    CancellationPolicy,
    ReservationType,
    RequestType,
    LodgingRequestStatus,
    State,
    TaxType,
}

/// <summary>
/// One selectable value in an admin-managed lookup list. Rows are never hard-deleted: "deleting" sets
/// <see cref="IsActive"/> to false, which hides the value from new selections while existing records that
/// reference it keep working. <see cref="Code"/> is the stable key records store (for the built-in values, the name the
/// application logic refers to); it is fixed at creation, while admins manage the display name, order and visibility.
/// Admins can add values to every list. Clients (pet type) and Contract taxes store the row's Id; the rest store the Code.
/// </summary>
public class LookupValue : AuditableEntity
{
    public LookupCategory Category { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    /// <summary>Payment methods only: a contract paid this way records the card's last four digits and funded amount.</summary>
    public bool IsCard { get; set; }
    /// <summary>Payment methods only: a contract paid this way records a PO number or other details.</summary>
    public bool RequiresDescription { get; set; }
}
