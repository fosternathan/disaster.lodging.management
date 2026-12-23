namespace LodgingOps.Domain.Enums;

public enum DisasterResponseStatus
{
    Open,
    Closed,
}

public enum ClientStatus
{
    New,
    Assigned,
    CheckedIn,
    CheckedOut,
    LockedOut,
}

public enum PetType
{
    Cat,
    Dog,
    Other,
}

// The five types below are admin-extensible lookups (see LookupValue): records store the LookupValue.Code as a
// string, and these constants name the built-in codes the application logic refers to. They are deliberately not
// enums, so an admin can add values the code has never heard of.

public static class CancellationPolicy
{
    public const string Hours24 = "Hours24";
    public const string Hours48 = "Hours48";
    public const string Hours72 = "Hours72";
    public const string Hours73Plus = "Hours73Plus";
}

public static class PaymentMethod
{
    public const string DirectBill = "DirectBill";
    public const string CreditCard = "CreditCard";
}

public static class ReservationType
{
    public const string Client = "Client";
    public const string Ftap = "Ftap";
    public const string Staff = "Staff";
    public const string Oc = "Oc";
}

/// <summary>
/// The built-in Request Type codes from the legacy app. Only New, Extension, and
/// Cancellation drive Contract Amendment creation (see ContractAmendment).
/// </summary>
public static class LodgingRequestActionType
{
    public const string New = "New";
    public const string CheckIn = "CheckIn";
    public const string CheckOut = "CheckOut";
    public const string Extension = "Extension";
    public const string LockOut = "LockOut";
    public const string Modification = "Modification";
    public const string Cancellation = "Cancellation";
    public const string RoomHotelMove = "RoomHotelMove";
}

public static class LodgingRequestStatus
{
    public const string New = "New";
    public const string InProgress = "InProgress";
    public const string Completed = "Completed";
    public const string Cancelled = "Cancelled";
    public const string OnHold = "OnHold";
    /// <summary>Submitted by a DR user and waiting to be checked.</summary>
    public const string Validate = "Validate";
}

/// <summary>
/// Contract/Amendment e-signature lifecycle. Net-new vs. the legacy app, which
/// never had a working status beyond date-derived Active/Inactive/Archived.
/// </summary>
public enum ContractStatus
{
    Draft,
    Sent,
    Executed,
    Error,
    Voided,
}

public enum AppRole
{
    Viewer,
    FullAccess,
    Admin,
    /// <summary>Submit-only: raises lodging requests and sees submissions for their assigned Disaster Responses; no edits, and nothing else in the app.</summary>
    DrUser,
}

/// <summary>
/// Date/DR-derived "is this contract live right now" view — the legacy
/// app's Active/Inactive/Archived computation (GetActiveContracts etc.),
/// which drove its Contracts-screen tabs and Home dashboard KPIs. Distinct
/// from ContractStatus (the e-signature lifecycle): a contract can be
/// Executed and still be Inactive (date range hasn't started yet) or
/// Archived (its Disaster Response closed).
/// </summary>
public enum ContractAvailability
{
    Active,
    Inactive,
    Archived,
}

/// <summary>How a user is allowed to sign in. Chosen per user on the Users page.</summary>
public enum SignInMethod
{
    /// <summary>Only with a code emailed to their address.</summary>
    Email,
    /// <summary>Only with Microsoft (Entra ID). Not available where Entra ID is not set up.</summary>
    Entra,
    /// <summary>Either way.</summary>
    Either,
}
