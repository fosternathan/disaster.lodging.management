using System.Text.RegularExpressions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Mapping;

/// <summary>
/// A request can be cancelled or extended any number of times. Its "-A{n}" amendments record the rooms given up:
/// every Cancellation, and the Extensions made by Cancel / Extend (those are left off the reservation report).
/// </summary>
public static partial class RequestAmendments
{
    [GeneratedRegex(@"-A\d+$")]
    private static partial Regex Suffix();

    /// <summary>The Request Id an amendment belongs to; the Id itself when it is not an amendment.</summary>
    public static string BaseRequestId(string requestId) => Suffix().Replace(requestId, "");

    public static bool IsAmendment(string requestId) => Suffix().IsMatch(requestId);

    public static bool IsAmendmentOf(string requestId, string baseRequestId) =>
        requestId != baseRequestId && Suffix().IsMatch(requestId) && BaseRequestId(requestId) == baseRequestId;

    public static bool GivesUpRooms(LodgingRequest r) =>
        r.Status != LodgingRequestStatus.Cancelled
        && (r.ActionType == LodgingRequestActionType.Cancellation
            || (r.ActionType == LodgingRequestActionType.Extension && !r.IncludeOnReservationReport));
}
