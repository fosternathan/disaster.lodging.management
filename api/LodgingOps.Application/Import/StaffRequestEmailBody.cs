using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using LodgingOps.Application.Mapping;

namespace LodgingOps.Application.Import;

/// <summary>One row of the Modification / Cancellation room table: the original end date and the new date.</summary>
public sealed record RoomDateChange(DateOnly OriginalEndDate, DateOnly NewDate);

/// <summary>
/// The details in the body of a staff lodging request email (Request, Modification or Cancellation). Everything is optional
/// because the three layouts differ and a sender can leave fields blank; the handler decides what it needs.
/// </summary>
public sealed record StaffRequestEmailBody(
    string? RequestNumber,
    string? OriginalRequestNumber,
    string? DrName,
    string? WorkLocation,
    string? WorkLocationAddress,
    int BedsRequested,
    int AdaBedsRequested,
    DateOnly? StartDate,
    DateOnly? EndDate,
    string? Comments,
    string? AdditionalComments,
    string? LodgingName,
    string? LodgingAddress,
    string? RequestedByName,
    string? RequestedByPhone,
    string? RequestedByEmail,
    string? RequestedByUnit,
    IReadOnlyList<RoomDateChange> RoomChanges,
    bool RoomTableMalformed)
{
    private static readonly string[] Labels =
    [
        "Lodging Request Number", "Original Lodging Request Number", "DR Number", "DR Name", "Work Location",
        "Work Location Address", "Beds Requested", "ADA Beds Requested", "Start Date", "End Date", "Comments",
        "Lodging Name", "Lodging Address",
    ];

    // The email comes from outside, so every pattern has a timeout (see HtmlText) rather than being allowed to run unbounded.
    private static readonly TimeSpan RegexTimeout = TimeSpan.FromSeconds(2);
    private static readonly Regex DatePattern = new(@"\b\d{1,2}/\d{1,2}/\d{4}\b", RegexOptions.Compiled, RegexTimeout);
    private static readonly Regex EmailPattern = new(@"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", RegexOptions.Compiled, RegexTimeout);
    private static readonly Regex PhonePattern = new(@"^[\d\s().+\-]{7,}$", RegexOptions.Compiled, RegexTimeout);

    // Senders may put their organization's short name before the request number label ("XYZ Lodging Request Number").
    private static readonly Regex OrganizationPrefix = new(@"^(Original )?(?!Original )\w+ (?=Lodging Request Number$)", RegexOptions.Compiled | RegexOptions.IgnoreCase, RegexTimeout);

    /// <summary>Parses the HTML body when there is one, otherwise the plain-text body.</summary>
    public static StaffRequestEmailBody Parse(string? html, string? text)
    {
        var plain = !string.IsNullOrWhiteSpace(html) ? HtmlToText(html) : Normalize(text ?? string.Empty);
        var lines = plain.Split('\n').Select(l => l.Trim()).ToList();

        // "Label: value" lines, keyed by label. A later duplicate label does not overwrite the first.
        var fields = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        for (var i = 0; i < lines.Count; i++)
        {
            var colon = lines[i].IndexOf(':');
            if (colon <= 0) continue;
            var label = OrganizationPrefix.Replace(lines[i][..colon].Trim(), "$1");
            if (!Labels.Contains(label, StringComparer.OrdinalIgnoreCase) || fields.ContainsKey(label)) continue;

            var value = lines[i][(colon + 1)..].Trim();
            // Comments can run onto following lines until the next blank line.
            if (label.Equals("Comments", StringComparison.OrdinalIgnoreCase))
            {
                var extra = lines.Skip(i + 1).TakeWhile(l => l.Length > 0 && !IsSectionHeader(l)).ToList();
                if (extra.Count > 0) value = string.Join(" ", new[] { value }.Concat(extra).Where(s => s.Length > 0));
            }
            fields[label] = value;
        }

        string? Get(string label) => fields.TryGetValue(label, out var v) && v.Length > 0 ? v : null;

        var roomsStart = lines.FindIndex(l => l.StartsWith("Rooms:", StringComparison.OrdinalIgnoreCase));
        var additionalStart = lines.FindIndex(l => l.StartsWith("Additional Comments", StringComparison.OrdinalIgnoreCase));
        var requestedByStart = lines.FindIndex(l => l.StartsWith("Requested By", StringComparison.OrdinalIgnoreCase));

        var (changes, malformed) = ReadRoomChanges(lines, roomsStart, additionalStart >= 0 ? additionalStart : requestedByStart);

        string? additional = null;
        if (additionalStart >= 0)
        {
            var end = requestedByStart > additionalStart ? requestedByStart : lines.Count;
            var joined = string.Join(" ", lines.Skip(additionalStart + 1).Take(end - additionalStart - 1).Where(l => l.Length > 0));
            additional = joined.Length > 0 ? joined : null;
        }

        string? name = null, phone = null, email = null, unit = null;
        if (requestedByStart >= 0)
        {
            var block = lines.Skip(requestedByStart + 1).Where(l => l.Length > 0).ToList();
            email = block.Select(l => EmailPattern.Match(l)).FirstOrDefault(m => m.Success)?.Value;
            phone = block.FirstOrDefault(l => PhonePattern.IsMatch(l));
            var rest = block.Where(l => l != phone && !EmailPattern.IsMatch(l)).ToList();
            name = rest.ElementAtOrDefault(0);
            unit = rest.ElementAtOrDefault(1);
        }

        return new StaffRequestEmailBody(
            Get("Lodging Request Number"),
            Get("Original Lodging Request Number"),
            Get("DR Name"),
            Get("Work Location"),
            Get("Work Location Address"),
            ParseCount(Get("Beds Requested")),
            ParseCount(Get("ADA Beds Requested")),
            ParseDate(Get("Start Date")),
            ParseDate(Get("End Date")),
            Get("Comments"),
            additional,
            Get("Lodging Name"),
            Get("Lodging Address"),
            name, phone, email, unit,
            changes, malformed);
    }

    /// <summary>The text stored in the new request's notes, so nothing from the email is lost.</summary>
    public string ToNotes(StaffRequestEmailType type)
    {
        var parts = new List<string>();
        if (type == StaffRequestEmailType.Request)
        {
            if (WorkLocation is not null) parts.Add($"Work location: {WorkLocation}{(WorkLocationAddress is null ? "" : $" ({WorkLocationAddress})")}");
            if (StartDate is not null || EndDate is not null) parts.Add($"Dates: {StartDate:MM/dd/yyyy} to {EndDate:MM/dd/yyyy}");
            if (Comments is not null) parts.Add($"Comments: {Comments}");
        }
        else
        {
            if (OriginalRequestNumber is not null) parts.Add($"Original request: {OriginalRequestNumber}");
            if (LodgingName is not null) parts.Add($"Lodging: {LodgingName}{(LodgingAddress is null ? "" : $" ({LodgingAddress})")}");
            if (RoomChanges.Count > 0)
            {
                var label = type == StaffRequestEmailType.Cancellation ? "cancel effective" : "new end date";
                parts.Add($"Rooms ({RoomChanges.Count}): " + string.Join("; ", RoomChanges.Select(r => $"{label} {r.NewDate:MM/dd/yyyy} (was {r.OriginalEndDate:MM/dd/yyyy})")));
            }
        }
        if (AdditionalComments is not null) parts.Add($"Additional comments: {AdditionalComments}");

        var requester = string.Join(", ", new[] { RequestedByName, RequestedByPhone, RequestedByEmail, RequestedByUnit }.Where(s => !string.IsNullOrWhiteSpace(s)));
        if (requester.Length > 0) parts.Add($"Requested by: {requester}");

        return string.Join("\n", parts);
    }

    // The room table's dates, in order, are (original end, new date) pairs. Counting pairs gives the room count and works
    // whether the mail client rendered the table as rows or as one cell per line. An odd number of dates means a bad table.
    private static (IReadOnlyList<RoomDateChange> Changes, bool Malformed) ReadRoomChanges(List<string> lines, int start, int end)
    {
        if (start < 0) return ([], false);
        var stop = end > start ? end : lines.Count;
        var dates = DatePattern.Matches(string.Join("\n", lines.Skip(start).Take(stop - start)))
            .Select(m => ParseDate(m.Value)).ToList();

        if (dates.Count == 0) return ([], false);
        if (dates.Count % 2 != 0 || dates.Any(d => d is null)) return ([], true);

        var changes = new List<RoomDateChange>();
        for (var i = 0; i < dates.Count; i += 2) changes.Add(new RoomDateChange(dates[i]!.Value, dates[i + 1]!.Value));
        return (changes, false);
    }

    private static bool IsSectionHeader(string line) =>
        line.StartsWith("Additional Comments", StringComparison.OrdinalIgnoreCase) || line.StartsWith("Requested By", StringComparison.OrdinalIgnoreCase);

    private static int ParseCount(string? raw) => int.TryParse(raw, out var n) && n > 0 ? n : 0;

    private static DateOnly? ParseDate(string? raw) =>
        DateOnly.TryParseExact(raw?.Trim(), "M/d/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;

    private static string HtmlToText(string html) => HtmlText.ToPlainText(html);

    private static string Normalize(string s) => HtmlText.Normalize(s.Length <= HtmlText.MaxLength ? s : s[..HtmlText.MaxLength]);
}
