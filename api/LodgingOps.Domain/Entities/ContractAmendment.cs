using LodgingOps.Domain.Common;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// A Contract Amendment, created by a Lodging Request Cancellation or
/// Extension that affects rooms/dates/nights already under an executed
/// Contract (RFP Section 5.5). Net-new table — see the class remark on
/// Contract for why this isn't a port of the legacy ContractVersion hack.
/// </summary>
public class ContractAmendment : AuditableEntity
{
    public int ContractId { get; set; }
    public Contract? Contract { get; set; }

    /// <summary>1, 2, 3... per Contract. AmendmentId is derived as "{ContractId}-A{Sequence}".</summary>
    public int Sequence { get; set; }

    /// <summary>Denormalized for fast lookup/display: "{ContractId}-A{Sequence}".</summary>
    public string AmendmentId { get; set; } = string.Empty;

    /// <summary>The Cancellation or Extension Lodging Request that triggered this amendment.</summary>
    public int LodgingRequestId { get; set; }
    public LodgingRequest? LodgingRequest { get; set; }

    public string ChangeDescription { get; set; } = string.Empty;

    /// <summary>
    /// This version's own effective date range — snapshotted from the Contract
    /// at creation (extended out to a new check-out date for an Extension),
    /// then independently editable. Drives this amendment's own computed
    /// Availability, the same way Contract.StartDate/EndDate drive its.
    /// </summary>
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }

    public ContractStatus Status { get; set; } = ContractStatus.Draft;
    public string? EnvelopeId { get; set; }
    public string? SignedDocumentPath { get; set; }
    public string? ErrorMessage { get; set; }
}
