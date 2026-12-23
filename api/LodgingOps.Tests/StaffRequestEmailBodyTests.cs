using LodgingOps.Application.Import;
using static LodgingOps.Tests.ImportEmailFixtures;

namespace LodgingOps.Tests;

public class StaffRequestEmailBodyTests
{
    [Fact]
    public void Reads_a_request()
    {
        var body = StaffRequestEmailBody.Parse(null, RequestText());

        Assert.Equal("570-0335", body.RequestNumber);
        Assert.Null(body.OriginalRequestNumber);
        Assert.Equal("Perry County, Ohio 8/26 - FLD", body.DrName);
        Assert.Equal("Coburn United Methodist Church - Zanesville OH", body.WorkLocation);
        Assert.Equal("3618 Maple Ave, Zanesville, OH, 43701", body.WorkLocationAddress);
        Assert.Equal(4, body.BedsRequested);
        Assert.Equal(0, body.AdaBedsRequested); // blank
        Assert.Equal(new DateOnly(2026, 9, 21), body.StartDate);
        Assert.Equal(new DateOnly(2026, 9, 29), body.EndDate);
        Assert.Equal("4 rooms near above location", body.Comments);
        Assert.Null(body.AdditionalComments);
        Assert.Equal("Pat Example", body.RequestedByName);
        Assert.Equal("555-0100", body.RequestedByPhone);
        Assert.Equal("pat.example@example.org", body.RequestedByEmail);
        Assert.Equal("Staff Services", body.RequestedByUnit);
        Assert.Empty(body.RoomChanges);
    }

    [Fact]
    public void Reads_ada_beds_and_a_multi_line_comment()
    {
        var text = RequestText(beds: "3", ada: "2").Replace("Comments: 4 rooms near above location", "Comments: near the church\nand away from the highway");

        var body = StaffRequestEmailBody.Parse(null, text);

        Assert.Equal(3, body.BedsRequested);
        Assert.Equal(2, body.AdaBedsRequested);
        Assert.Equal("near the church and away from the highway", body.Comments);
    }

    [Fact]
    public void Reads_a_modification_from_an_html_table()
    {
        var body = StaffRequestEmailBody.Parse(ModificationHtml(), null);

        Assert.Equal("570-0336", body.RequestNumber);
        Assert.Equal("570-0188", body.OriginalRequestNumber);
        Assert.Equal("La Quinta Inn - Grove City", body.LodgingName);
        Assert.Equal("3962 Jackpot Rd, Grove City, OH, 43123", body.LodgingAddress);
        var room = Assert.Single(body.RoomChanges);
        Assert.Equal(new DateOnly(2026, 9, 21), room.OriginalEndDate);
        Assert.Equal(new DateOnly(2026, 9, 24), room.NewDate);
        Assert.False(body.RoomTableMalformed);
        Assert.Equal("pat.example@example.org", body.RequestedByEmail);
    }

    [Fact]
    public void Reads_a_cancellation_whose_table_cells_are_one_per_line()
    {
        var body = StaffRequestEmailBody.Parse(null, CancellationText());

        Assert.Equal("570-0312", body.OriginalRequestNumber);
        Assert.Equal(5, body.RoomChanges.Count);
        Assert.All(body.RoomChanges, r =>
        {
            Assert.Equal(new DateOnly(2026, 9, 25), r.OriginalEndDate);
            Assert.Equal(new DateOnly(2026, 9, 22), r.NewDate);
        });
    }

    [Fact]
    public void An_odd_number_of_room_dates_is_flagged_as_a_malformed_table()
    {
        var text = CancellationText(rooms: 1).Replace("09/22/2026", string.Empty);

        var body = StaffRequestEmailBody.Parse(null, text);

        Assert.True(body.RoomTableMalformed);
        Assert.Empty(body.RoomChanges);
    }

    [Fact]
    public void Prefers_html_over_text_and_handles_entities_and_non_breaking_spaces()
    {
        var html = "<p>Lodging Request Number:&nbsp;570-0335</p><p>Work Location: Smith &amp; Sons Hall</p>";

        var body = StaffRequestEmailBody.Parse(html, "Lodging Request Number: 999-9999");

        Assert.Equal("570-0335", body.RequestNumber);
        Assert.Equal("Smith & Sons Hall", body.WorkLocation);
    }

    [Fact]
    public void An_empty_body_parses_to_nothing_without_throwing()
    {
        var body = StaffRequestEmailBody.Parse(null, null);

        Assert.Null(body.RequestNumber);
        Assert.Equal(0, body.BedsRequested);
        Assert.Empty(body.RoomChanges);
    }

    [Fact]
    public void Notes_keep_the_location_dates_comments_and_requester_for_a_request()
    {
        var notes = StaffRequestEmailBody.Parse(null, RequestText()).ToNotes(StaffRequestEmailType.Request);

        Assert.Contains("Work location: Coburn United Methodist Church - Zanesville OH (3618 Maple Ave, Zanesville, OH, 43701)", notes);
        Assert.Contains("Dates: 09/21/2026 to 09/29/2026", notes);
        Assert.Contains("Comments: 4 rooms near above location", notes);
        Assert.Contains("Requested by: Pat Example, 555-0100, pat.example@example.org, Staff Services", notes);
    }

    [Fact]
    public void Notes_keep_the_hotel_and_room_dates_for_a_modification_and_a_cancellation()
    {
        var modification = StaffRequestEmailBody.Parse(ModificationHtml(), null).ToNotes(StaffRequestEmailType.Modification);
        var cancellation = StaffRequestEmailBody.Parse(null, CancellationText(rooms: 2)).ToNotes(StaffRequestEmailType.Cancellation);

        Assert.Contains("Lodging: La Quinta Inn - Grove City (3962 Jackpot Rd, Grove City, OH, 43123)", modification);
        Assert.Contains("new end date 09/24/2026 (was 09/21/2026)", modification);
        Assert.Contains("Original request: 570-0312", cancellation);
        Assert.Contains("Lodging: Super 8 Hotel - Coshocton", cancellation);
        Assert.Contains("Rooms (2): cancel effective 09/22/2026 (was 09/25/2026)", cancellation);
    }

    [Theory]
    [InlineData("Lodging Request Number: 570-0335", "Original Lodging Request Number: 570-0100")]
    [InlineData("XYZ Lodging Request Number: 570-0335", "Original XYZ Lodging Request Number: 570-0100")]
    public void Request_number_labels_are_read_with_or_without_an_organization_prefix(string number, string original)
    {
        var body = StaffRequestEmailBody.Parse(null, $"{number}\n{original}");

        Assert.Equal("570-0335", body.RequestNumber);
        Assert.Equal("570-0100", body.OriginalRequestNumber);
    }
}
