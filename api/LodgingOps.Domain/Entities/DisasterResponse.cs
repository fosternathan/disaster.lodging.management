using LodgingOps.Domain.Common;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Domain.Entities;

public class DisasterResponse : AuditableEntity
{
    /// <summary>Optimistic-concurrency token: a save fails when the row changed since the editor read it (see ConcurrencyTokens).</summary>
    public byte[] RowVersion { get; set; } = [];
    public string Name { get; set; } = string.Empty;
    public int DrNumber { get; set; }
    public int FiscalYear { get; set; }

    /// <summary>
    /// DRO identifier, "{DrNumber}-{two-digit FiscalYear}" (e.g. 123 / 2025 → "123-25").
    /// Calculated from DrNumber and FiscalYear — not stored — so it can never drift when either changes.
    /// Also the prefix for generated Request Ids (e.g. "123-25C-Smith-01").
    /// </summary>
    public string DroNumber => $"{DrNumber}-{FiscalYear % 100:D2}";

    public DisasterResponseStatus Status { get; set; } = DisasterResponseStatus.Open;

    /// <summary>Whether DR users can raise Staff / Client lodging requests against this DR. Turn off to keep the DR off the request form.</summary>
    public bool AllowStaffRequests { get; set; } = true;
    public bool AllowClientRequests { get; set; } = true;

    /// <summary>DR-only users (by sign-in email) who can submit requests for, and see requests on, this DR.</summary>
    public List<DisasterResponseUser> Users { get; set; } = [];

    public List<DisasterResponseFeatureFlag> FeatureFlags { get; set; } = [];
    public List<Client> Clients { get; set; } = [];
    public List<LodgingRequest> LodgingRequests { get; set; } = [];
    public List<Contract> Contracts { get; set; } = [];
}

/// <summary>
/// Per-DR enablement for an automated process (e.g. NCS Form import, contract
/// auto-generation). Not every DR uses every process — RFP Section 3 requires
/// administrators to control this per DR, per feature, without a schema change
/// each time a new automated process is added.
/// </summary>
public class DisasterResponseFeatureFlag
{
    public int Id { get; set; }
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }

    public string FeatureKey { get; set; } = string.Empty;
    public bool IsEnabled { get; set; }
}

/// <summary>Assigns a DR-only user to a Disaster Response. A user can be assigned to several DRs.</summary>
public class DisasterResponseUser
{
    public int Id { get; set; }
    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }

    /// <summary>Sign-in email, stored lower-case.</summary>
    public string UserEmail { get; set; } = string.Empty;
}
