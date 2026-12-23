namespace LodgingOps.Application.Abstractions;

/// <summary>
/// Generates Lodging Request IDs per UC-1, the same way regardless of intake
/// path (manual entry, NCS Form import, Volunteer Connection import).
/// Client format: "{DroNumber}C-{LastName}-{NN}". Staff format: "{DroNumber}-{NNNN}".
/// </summary>
public interface IRequestIdGenerator
{
    Task<string> GenerateClientRequestIdAsync(int disasterResponseId, string droNumber, string clientLastName, CancellationToken cancellationToken);
    Task<string> GenerateStaffRequestIdAsync(int disasterResponseId, string droNumber, CancellationToken cancellationToken, string? vcnNumber = null);

    /// <summary>
    /// Cancellation / Extension request ID = "{original RequestId}-A{n}" (same for staff and client requests),
    /// where n continues the highest amendment number already used for that original request (starting at 1).
    /// </summary>
    Task<string> GenerateAmendmentRequestIdAsync(int disasterResponseId, string originalRequestId, CancellationToken cancellationToken);

    /// <summary>Amendment ID = "{ContractId}-A{Sequence}", sequence 1, 2, 3... per Contract.</summary>
    Task<(int Sequence, string AmendmentId)> GenerateNextAmendmentIdAsync(int contractPk, int contractId, CancellationToken cancellationToken);
}
