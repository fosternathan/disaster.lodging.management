using LodgingOps.Domain.Enums;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// One email read from the import mailbox and what was done with it. Kept separate from the audit log, which records
/// field-level data changes; this records import decisions, including emails that were rejected and created nothing.
/// </summary>
public class ImportLogEntry
{
    public long Id { get; set; }

    /// <summary>The email's Message-ID header; used to make sure an email is never processed twice.</summary>
    public string MessageId { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string FromAddress { get; set; } = string.Empty;
    public DateTime ReceivedAtUtc { get; set; }
    public DateTime ProcessedAtUtc { get; set; }

    public ImportOutcome Outcome { get; set; }
    /// <summary>Human-readable reason or result, e.g. "No Disaster Response matches 570-2027."</summary>
    public string Message { get; set; } = string.Empty;

    public int? DisasterResponseId { get; set; }
    /// <summary>The Request Id that was created, when the outcome is Imported.</summary>
    public string? RequestId { get; set; }
}
