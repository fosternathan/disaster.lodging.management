using System.Net;
using System.Text;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Mapping;

/// <summary>
/// Turns everything a DR user entered on the request form into one HTML note, so staff see the whole
/// submission in the request's Notes (the form collects far more than the request has fields for).
/// Every value is HTML-encoded; the output only uses tags the Notes editor allows.
/// </summary>
public static class DrRequestNoteBuilder
{
    public static string TypeLabel(string type) => type switch
    {
        LodgingRequestActionType.New => "New request",
        LodgingRequestActionType.LockOut => "Lock Out",
        LodgingRequestActionType.RoomHotelMove => "Room/Hotel Move",
        LodgingRequestActionType.CheckOut => "Check Out",
        LodgingRequestActionType.CheckIn => "Check In",
        LodgingRequestActionType.Modification => "Lodging change",
        _ => type.ToString(),
    };

    public static string Build(SubmitDrRequestDto dto, string submitterEmail, string? headOfHousehold)
    {
        var i = dto.Intake;
        var lines = new List<(string Label, string? Value)>();
        void Add(string label, string? value) => lines.Add((label, value));
        static string? Text(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim();
        static string? YesNo(bool? v) => v is null ? null : v.Value ? "Yes" : "No";
        static string? Date(DateOnly? d) => d?.ToString("M/d/yyyy");

        Add("Request type", TypeLabel(dto.IsStaff ? LodgingRequestActionType.Modification : dto.ActionType));

        if (dto.IsStaff)
        {
            Add("Responder name(s)", Text(i.ResponderNames));
            Add("Group / Activity", Text(i.GroupActivity));
            Add("New work location", Text(i.NewWorkLocation));
            Add("New lodging start date", Date(dto.RequestDate));
            Add("Nights, or check-out date", Text(i.NightsOrCheckOut));
            Add("Slept last night", Text(i.SleptLastNight));
            Add("Conference rooms needed", dto.StaffConferenceRoomsNeeded > 0 ? dto.StaffConferenceRoomsNeeded.ToString() : null);
            Add("Working night shift", YesNo(i.NightShift));
            Add("Departing by air", YesNo(i.AirTravel));
            if (i.AirTravel == true)
            {
                Add("Airport", Text(i.Airport));
                Add("Flight departure", Text(i.FlightDeparture));
            }
        }
        else
        {
            Add("Head of Household", Text(headOfHousehold));
            Add("New NCS client", YesNo(i.IsNewClient));
            if (dto.NewClient is { } nc)
            {
                Add("RC Care case number", Text(nc.RcCareCaseNumber));
                Add("People in household", nc.NumberOfPeople > 0 ? nc.NumberOfPeople.ToString() : null);
                Add("Pets", nc.NumberOfPets > 0 ? nc.NumberOfPets.ToString() : "0");
                if (nc.NumberOfPets > 0) Add("Pet type(s)", Text(nc.PetTypes));
                Add("Cars", nc.NumberOfVehicles.ToString());
            }
            Add("Currently staying at", Text(i.CurrentLocation));
            Add("Current room number", Text(i.CurrentRoomNumber));
            Add("Housed at / desired location", Text(i.DesiredLocation));
            if (dto.ActionType is LodgingRequestActionType.New or LodgingRequestActionType.RoomHotelMove)
            {
                Add("New lodging start date", Date(dto.RequestDate));
                Add("Rooms needed", dto.NumberOfRooms > 0 ? dto.NumberOfRooms.ToString() : null);
                Add("ADA room needed", dto.NeedsAdaRoom ? "Yes" : "No");
                Add("Length of stay (nights)", dto.LengthOfStayDays > 0 ? dto.LengthOfStayDays.ToString() : null);
                Add("Why multiple rooms", Text(i.MultiRoomReason));
                Add("Supporting reason", Text(i.MultiRoomSupportingReason));
            }
            Add("Extend by (days)", i.ExtensionDays?.ToString());
            Add(dto.ActionType == LodgingRequestActionType.LockOut ? "Lock out date" : "Check out date", Date(i.EventDate));
            Add("Lock out reason", Text(i.EventReason));
        }

        Add("Submitted by", Text(string.Join(", ", new[] { Text(i.SubmitterName), Text(i.SubmitterPhone), Text(submitterEmail) }.Where(v => v is not null))));

        var html = new StringBuilder("<p><strong>Submitted through the DR lodging request form</strong></p><ul>");
        foreach (var (label, value) in lines.Where(l => l.Value is not null))
            html.Append("<li><strong>").Append(WebUtility.HtmlEncode(label)).Append(":</strong> ").Append(WebUtility.HtmlEncode(value!)).Append("</li>");
        html.Append("</ul>");

        if (Text(dto.Notes) is { } notes)
        {
            html.Append("<p><strong>Notes</strong></p><p>")
                .Append(WebUtility.HtmlEncode(notes).Replace("\r\n", "\n").Replace("\n", "<br>"))
                .Append("</p>");
        }
        return html.ToString();
    }
}
