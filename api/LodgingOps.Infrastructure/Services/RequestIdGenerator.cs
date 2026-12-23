using System.Text.RegularExpressions;
using LodgingOps.Application.Abstractions;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Hardened vs. the legacy Power Fx implementation: that code took the
/// single most-recently-sorted matching RequestId and incremented its
/// suffix, which breaks if sort order and numeric order ever diverge. This
/// takes a true MAX over every matching RequestId's numeric suffix.
/// </summary>
public class RequestIdGenerator : IRequestIdGenerator
{
    private readonly IApplicationDbContext _db;

    public RequestIdGenerator(IApplicationDbContext db)
    {
        _db = db;
    }

    public async Task<string> GenerateClientRequestIdAsync(int disasterResponseId, string droNumber, string clientLastName, CancellationToken cancellationToken)
    {
        var prefix = $"{droNumber}C-{clientLastName}";
        var matchPattern = $"^{Regex.Escape(prefix)}-(\\d{{2}})$";

        var candidates = await _db.LodgingRequests
            .Where(l => l.DisasterResponseId == disasterResponseId && l.RequestId.StartsWith(prefix + "-"))
            .Select(l => l.RequestId)
            .ToListAsync(cancellationToken);

        var next = NextSequence(candidates, matchPattern);
        return $"{prefix}-{next:D2}";
    }

    public async Task<string> GenerateStaffRequestIdAsync(int disasterResponseId, string droNumber, CancellationToken cancellationToken, string? vcnNumber = null)
    {
        var prefix = droNumber;

        // A VCN Number supplies the last four digits (VCN 646-0022 -> 646-27-0022). If that id is already
        // taken, or the VCN has fewer than four digits, the next number in sequence is used instead.
        var digits = new string((vcnNumber ?? "").Where(char.IsAsciiDigit).ToArray());
        if (digits.Length >= 4)
        {
            var fromVcn = $"{prefix}-{digits[^4..]}";
            if (!await _db.LodgingRequests.AnyAsync(l => l.RequestId == fromVcn, cancellationToken))
                return fromVcn;
        }
        var matchPattern = $"^{Regex.Escape(prefix)}-(\\d{{4}})$";

        var candidates = await _db.LodgingRequests
            .Where(l => l.DisasterResponseId == disasterResponseId && l.ClientId == null && l.RequestId.StartsWith(prefix + "-"))
            .Select(l => l.RequestId)
            .ToListAsync(cancellationToken);

        var next = NextSequence(candidates, matchPattern);
        return $"{prefix}-{next:D4}";
    }

    public async Task<string> GenerateAmendmentRequestIdAsync(int disasterResponseId, string originalRequestId, CancellationToken cancellationToken)
    {
        // Amend the base request, never an amendment of an amendment.
        var baseId = AmendmentSuffix.Replace(originalRequestId, string.Empty);

        // Each original request numbers its own amendments, starting at -A1.
        var candidates = await _db.LodgingRequests
            .Where(l => l.DisasterResponseId == disasterResponseId && l.RequestId.StartsWith(baseId + "-A"))
            .Select(l => l.RequestId)
            .ToListAsync(cancellationToken);

        var next = NextSequence(candidates, $"^{Regex.Escape(baseId)}-A(\\d{{1,9}})$");
        return $"{baseId}-A{next}";
    }

    // At most 9 digits so the number always fits an int. A Request Id is user-editable, so one ending in "-A" and a very long
    // number must not be treated as a suffix, and must never overflow int.Parse and block later amendments.
    private static readonly Regex AmendmentSuffix = new(@"-A(\d{1,9})$");

    public async Task<(int Sequence, string AmendmentId)> GenerateNextAmendmentIdAsync(int contractPk, int contractId, CancellationToken cancellationToken)
    {
        var maxSequence = await _db.ContractAmendments
            .Where(a => a.ContractId == contractPk)
            .Select(a => (int?)a.Sequence)
            .MaxAsync(cancellationToken) ?? 0;

        var next = maxSequence + 1;
        return (next, $"{contractId}-A{next}");
    }

    private static int NextSequence(IReadOnlyCollection<string> existingIds, string matchPattern)
    {
        var regex = new Regex(matchPattern);
        var max = existingIds
            .Select(id => regex.Match(id))
            .Where(m => m.Success)
            .Select(m => int.Parse(m.Groups[1].Value))
            .DefaultIfEmpty(0)
            .Max();

        return max + 1;
    }
}
