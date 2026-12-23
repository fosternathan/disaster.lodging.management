using LodgingOps.Application.Abstractions;

namespace LodgingOps.Tests;

/// <summary>Staff lodging request emails shaped like the real ones (Request, Modification, Cancellation), with made-up people.</summary>
internal static class ImportEmailFixtures
{
    public const string Requester = "Pat Example\n555-0100\npat.example@example.org\nStaff Services\nExample Relief Organization";

    public static string RequestText(string number = "570-0335", string beds = "4", string ada = "", string start = "09/21/2026", string end = "09/29/2026") => $"""
        Please confirm receipt of this email.

        Request Details

        Lodging Request Number:{number}

        DR Number: 570-2027

        DR Name: Perry County, Ohio 8/26 - FLD

        Work Location: Coburn United Methodist Church - Zanesville OH

        Work Location Address: 3618 Maple Ave, Zanesville, OH, 43701

        Beds Requested: {beds}

        ADA Beds Requested: {ada}

        Start Date: {start}

        End Date: {end}

        Comments: 4 rooms near above location

        Additional Comments



        Requested By

        {Requester}
        """;

    /// <summary>A modification rendered as HTML, with the rooms as a real table (one row per room).</summary>
    public static string ModificationHtml(string number = "570-0336", string original = "570-0188", string originalEnd = "09/21/2026", string newEnd = "09/24/2026") => $"""
        <html><body>
        <p>Please confirm receipt of this email.</p>
        <p>Request Details</p>
        <p>Lodging Request Number:{number}</p>
        <p>Original Lodging Request Number:{original}</p>
        <p>Lodging Name: La Quinta Inn - Grove City</p>
        <p>Lodging Address: 3962 Jackpot Rd, Grove City, OH, 43123</p>
        <p>Rooms:</p>
        <table>
        <tr><th>Confirmation Identifier</th><th>Room Number</th><th>Occupants</th><th>Original End Date</th><th>Modified End Date</th></tr>
        <tr><td>GroveCity260902-3</td><td>Rm 302 Guest</td><td>Casey Guest</td><td>{originalEnd}</td><td>{newEnd}</td></tr>
        </table>
        <p>Additional Comments</p>
        <p>Requested By</p>
        <p>Pat Example</p><p>555-0100</p><p>pat.example@example.org</p><p>Staff Services</p><p>Example Relief Organization</p>
        </body></html>
        """;

    /// <summary>A cancellation as plain text with one table cell per line, which is how some mail clients flatten the table.</summary>
    public static string CancellationText(string number = "570-0347", string original = "570-0312", int rooms = 5) =>
        $"""
        Please confirm receipt of this email.

        Request Details

        Lodging Request Number:{number}

        Original Lodging Request Number:{original}

        Lodging Name: Super 8 Hotel - Coshocton

        Lodging Address: 70 S Whitewoman St, Coshocton, OH, 43812

        Rooms:

        Confirmation Identifier
        Room Number
        Occupants
        Original End Date
        Cancel Effective Date
        {string.Join("\n", Enumerable.Range(1, rooms).Select(i => $"27-570-0312\nRm ? Guest{i} 8680{i}\n09/25/2026\n09/22/2026"))}

        Additional Comments



        Requested By

        {Requester}
        """;

    public static InboundEmail Email(string subject, string? text = null, string? html = null, string messageId = "<m1@example.org>") =>
        new(messageId, subject, "pat.example@example.org", html, text, new DateTimeOffset(2026, 9, 10, 14, 0, 0, TimeSpan.Zero));
}
