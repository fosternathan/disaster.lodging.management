namespace LodgingOps.Domain.Enums;

/// <summary>What happened to an email read from the import mailbox.</summary>
public enum ImportOutcome
{
    /// <summary>A lodging request (or an extension/cancellation of one) was created.</summary>
    Imported,
    /// <summary>The subject is not a staff lodging request email, so it was skipped.</summary>
    Ignored,
    /// <summary>No Disaster Response matches the DR number and fiscal year in the subject.</summary>
    DrNotFound,
    /// <summary>The Disaster Response exists but is closed.</summary>
    DrNotOpen,
    /// <summary>The Disaster Response exists and is open, but Import Lodging Requests is switched off for it.</summary>
    ImportNotEnabled,
    /// <summary>A modification or cancellation refers to a request number the app does not have.</summary>
    OriginalNotFound,
    /// <summary>A request with this number was already imported.</summary>
    Duplicate,
    /// <summary>The email is a staff request email but could not be applied; a person needs to handle it.</summary>
    Rejected,
}
