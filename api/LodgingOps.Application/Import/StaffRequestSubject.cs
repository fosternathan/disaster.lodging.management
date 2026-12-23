using System.Text.RegularExpressions;

namespace LodgingOps.Application.Import;

public enum StaffRequestEmailType
{
    Request,
    Modification,
    Cancellation,
}

/// <summary>The parts of a staff lodging request email subject, e.g. "570-2027 Request 570-0335 - Wilshire".</summary>
/// <param name="DrNumber">570 in "570-2027".</param>
/// <param name="FiscalYear">The four-digit year, 2027 in "570-2027".</param>
/// <param name="RequestNumber">The staff request number, "570-0335".</param>
public sealed record StaffRequestSubject(int DrNumber, int FiscalYear, StaffRequestEmailType Type, string RequestNumber, string LastName)
{
    // "<DR>-<FY> <Type> <DR>-<seq> - <Last name>"; a leading "RE:" or "FW:" from a reply or forward is ignored.
    // The numbers are limited to 9 digits so they always fit an int: an email with a longer number is simply not a staff request.
    private static readonly Regex Pattern = new(
        @"^\s*(?:(?:re|fw|fwd)\s*:\s*)*(?<dr>\d{1,9})-(?<fy>\d{4})\s+(?<type>request|modification|cancellation)\s+(?<number>\d{1,9}-\d{1,9})\s+-\s+(?<name>.+?)\s*$",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(2));

    /// <summary>A real subject is a line; anything longer is not looked at.</summary>
    private const int MaxSubjectLength = 500;

    /// <summary>Parses a subject. Returns false (never throws) for anything that isn't a staff request email.</summary>
    public static bool TryParse(string? subject, out StaffRequestSubject? result)
    {
        result = null;
        if (string.IsNullOrWhiteSpace(subject)) return false;
        if (subject.Length > MaxSubjectLength) return false;

        Match match;
        try
        {
            match = Pattern.Match(subject);
        }
        catch (RegexMatchTimeoutException)
        {
            return false;
        }
        if (!match.Success) return false;

        result = new StaffRequestSubject(
            int.Parse(match.Groups["dr"].Value),
            int.Parse(match.Groups["fy"].Value),
            Enum.Parse<StaffRequestEmailType>(match.Groups["type"].Value, ignoreCase: true),
            match.Groups["number"].Value,
            match.Groups["name"].Value);
        return true;
    }
}
