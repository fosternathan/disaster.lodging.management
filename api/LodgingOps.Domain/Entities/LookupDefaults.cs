namespace LodgingOps.Domain.Entities;

/// <summary>The built-in lookup values. LookupSeeder creates any that are missing.</summary>
public static class LookupDefaults
{
    /// <summary>
    /// Values whose codes the application logic refers to (web, API or canvas app). An admin can rename or reorder
    /// them, but not hide them.
    /// </summary>
    private static readonly HashSet<(LookupCategory Category, string Code)> RequiredByApp =
    [
        (LookupCategory.PetType, "Other"),
        (LookupCategory.PaymentMethod, "DirectBill"),
        (LookupCategory.PaymentMethod, "CreditCard"),
        (LookupCategory.CancellationPolicy, "Hours24"),
        (LookupCategory.CancellationPolicy, "Hours48"),
        (LookupCategory.ReservationType, "Client"),
        (LookupCategory.ReservationType, "Staff"),
        (LookupCategory.RequestType, "New"),
        (LookupCategory.RequestType, "CheckIn"),
        (LookupCategory.RequestType, "CheckOut"),
        (LookupCategory.RequestType, "Extension"),
        (LookupCategory.RequestType, "LockOut"),
        (LookupCategory.RequestType, "Modification"),
        (LookupCategory.RequestType, "Cancellation"),
        (LookupCategory.RequestType, "RoomHotelMove"),
        (LookupCategory.LodgingRequestStatus, "New"),
        (LookupCategory.LodgingRequestStatus, "InProgress"),
        (LookupCategory.LodgingRequestStatus, "Completed"),
        (LookupCategory.LodgingRequestStatus, "Cancelled"),
        (LookupCategory.LodgingRequestStatus, "OnHold"),
        (LookupCategory.LodgingRequestStatus, "Validate"),
    ];

    public static bool IsRequiredByApp(LookupCategory category, string code) => RequiredByApp.Contains((category, code));

    /// <summary>What a built-in value asks for until an admin says otherwise (only payment methods ask for anything).</summary>
    public static (bool IsCard, bool RequiresDescription) PaymentDetails(LookupCategory category, string code) =>
        category == LookupCategory.PaymentMethod ? (code == "CreditCard", code == "DirectBill") : (false, false);

    public static readonly IReadOnlyList<(LookupCategory Category, string Code, string Name)> All =
    [
        (LookupCategory.PetType, "Cat", "Cat"),
        (LookupCategory.PetType, "Dog", "Dog"),
        (LookupCategory.PetType, "Other", "Other"),

        (LookupCategory.TaxType, "City", "City"),
        (LookupCategory.TaxType, "State", "State"),
        (LookupCategory.TaxType, "Local", "Local"),

        (LookupCategory.PaymentMethod, "DirectBill", "Direct Bill"),
        (LookupCategory.PaymentMethod, "CreditCard", "Credit Card"),

        (LookupCategory.CancellationPolicy, "Hours24", "24 hours"),
        (LookupCategory.CancellationPolicy, "Hours48", "48 hours"),
        (LookupCategory.CancellationPolicy, "Hours72", "72 hours"),
        (LookupCategory.CancellationPolicy, "Hours73Plus", "73+ hours"),

        (LookupCategory.ReservationType, "Client", "Client"),
        (LookupCategory.ReservationType, "Ftap", "FTAP"),
        (LookupCategory.ReservationType, "Staff", "Staff"),
        (LookupCategory.ReservationType, "Oc", "OC"),

        (LookupCategory.RequestType, "New", "New"),
        (LookupCategory.RequestType, "CheckIn", "Check In"),
        (LookupCategory.RequestType, "CheckOut", "Check Out"),
        (LookupCategory.RequestType, "Extension", "Extension"),
        (LookupCategory.RequestType, "LockOut", "Lock Out"),
        (LookupCategory.RequestType, "Modification", "Modification"),
        (LookupCategory.RequestType, "Cancellation", "Cancellation"),
        (LookupCategory.RequestType, "RoomHotelMove", "Room/Hotel Move"),

        (LookupCategory.LodgingRequestStatus, "New", "New"),
        (LookupCategory.LodgingRequestStatus, "InProgress", "In Progress"),
        (LookupCategory.LodgingRequestStatus, "Completed", "Completed"),
        (LookupCategory.LodgingRequestStatus, "Cancelled", "Cancelled"),
        (LookupCategory.LodgingRequestStatus, "OnHold", "On Hold"),
        (LookupCategory.LodgingRequestStatus, "Validate", "Validate"),

        // US states, the District of Columbia and the territories, alphabetical by name (the seeder derives sort order from this order).
        // Codes are the 2-letter USPS abbreviations that Hotels store.
        (LookupCategory.State, "AL", "Alabama"),
        (LookupCategory.State, "AK", "Alaska"),
        (LookupCategory.State, "AS", "American Samoa"),
        (LookupCategory.State, "AZ", "Arizona"),
        (LookupCategory.State, "AR", "Arkansas"),
        (LookupCategory.State, "CA", "California"),
        (LookupCategory.State, "CO", "Colorado"),
        (LookupCategory.State, "CT", "Connecticut"),
        (LookupCategory.State, "DE", "Delaware"),
        (LookupCategory.State, "DC", "District of Columbia"),
        (LookupCategory.State, "FL", "Florida"),
        (LookupCategory.State, "GA", "Georgia"),
        (LookupCategory.State, "GU", "Guam"),
        (LookupCategory.State, "HI", "Hawaii"),
        (LookupCategory.State, "ID", "Idaho"),
        (LookupCategory.State, "IL", "Illinois"),
        (LookupCategory.State, "IN", "Indiana"),
        (LookupCategory.State, "IA", "Iowa"),
        (LookupCategory.State, "KS", "Kansas"),
        (LookupCategory.State, "KY", "Kentucky"),
        (LookupCategory.State, "LA", "Louisiana"),
        (LookupCategory.State, "ME", "Maine"),
        (LookupCategory.State, "MD", "Maryland"),
        (LookupCategory.State, "MA", "Massachusetts"),
        (LookupCategory.State, "MI", "Michigan"),
        (LookupCategory.State, "MN", "Minnesota"),
        (LookupCategory.State, "MS", "Mississippi"),
        (LookupCategory.State, "MO", "Missouri"),
        (LookupCategory.State, "MT", "Montana"),
        (LookupCategory.State, "NE", "Nebraska"),
        (LookupCategory.State, "NV", "Nevada"),
        (LookupCategory.State, "NH", "New Hampshire"),
        (LookupCategory.State, "NJ", "New Jersey"),
        (LookupCategory.State, "NM", "New Mexico"),
        (LookupCategory.State, "NY", "New York"),
        (LookupCategory.State, "NC", "North Carolina"),
        (LookupCategory.State, "ND", "North Dakota"),
        (LookupCategory.State, "MP", "Northern Mariana Islands"),
        (LookupCategory.State, "OH", "Ohio"),
        (LookupCategory.State, "OK", "Oklahoma"),
        (LookupCategory.State, "OR", "Oregon"),
        (LookupCategory.State, "PA", "Pennsylvania"),
        (LookupCategory.State, "PR", "Puerto Rico"),
        (LookupCategory.State, "RI", "Rhode Island"),
        (LookupCategory.State, "SC", "South Carolina"),
        (LookupCategory.State, "SD", "South Dakota"),
        (LookupCategory.State, "TN", "Tennessee"),
        (LookupCategory.State, "TX", "Texas"),
        (LookupCategory.State, "VI", "U.S. Virgin Islands"),
        (LookupCategory.State, "UT", "Utah"),
        (LookupCategory.State, "VT", "Vermont"),
        (LookupCategory.State, "VA", "Virginia"),
        (LookupCategory.State, "WA", "Washington"),
        (LookupCategory.State, "WV", "West Virginia"),
        (LookupCategory.State, "WI", "Wisconsin"),
        (LookupCategory.State, "WY", "Wyoming"),
    ];
}
