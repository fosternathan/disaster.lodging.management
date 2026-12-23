using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Dtos;

/// <param name="DisasterResponse">"{DRO number} {name}" of the matched Disaster Response; null when the email could not be tied to one.</param>
public record ImportLogEntryDto(
    long Id,
    DateTime ProcessedAtUtc,
    DateTime ReceivedAtUtc,
    string Subject,
    string FromAddress,
    ImportOutcome Outcome,
    string Message,
    int? DisasterResponseId,
    string? DisasterResponse,
    string? RequestId);
