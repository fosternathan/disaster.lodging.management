using System.Globalization;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Mapping;

/// <summary>Builds the values that fill a signing template's placeholders from a Contract. Provider-neutral.</summary>
public static class ContractSigningTokens
{
    private static readonly Lazy<IReadOnlySet<string>> Names = new(() =>
        Build(new Contract { LodgingRequests = [new LodgingRequest()] }, previous: new Contract()).Keys.ToHashSet());

    /// <summary>The name of every value the app can put on a template, including the ones only an amendment has.</summary>
    public static IReadOnlySet<string> ValueNames => Names.Value;

    /// <summary>Requires <c>Hotel</c> and <c>DisasterResponse</c> to be loaded on the contract.</summary>
    /// <param name="originalRequestId">The request that first established the contract, from any of its versions; defaults to the one on this version.</param>
    public static Dictionary<string, string> Build(Contract c, string? additionalNotes = null, Contract? previous = null, string? originalRequestId = null, bool? paidByCard = null)
    {
        static string Money(decimal v) => v.ToString("0.00", CultureInfo.InvariantCulture);
        static string Date(DateOnly d) => d.ToString("MM/dd/yyyy", CultureInfo.InvariantCulture);

        var hotel = c.Hotel;
        var cityLine = string.Join(", ", new[] { hotel?.City, string.Join(' ', new[] { hotel?.StateCode, hotel?.ZipCode }.Where(s => !string.IsNullOrWhiteSpace(s))) }
            .Where(s => !string.IsNullOrWhiteSpace(s)));

        var values = new Dictionary<string, string>
        {
            ["Contract.Id"] = c.ContractId.ToString(CultureInfo.InvariantCulture),
            ["Contract.Version"] = c.Version.ToString(CultureInfo.InvariantCulture),
            ["Contract.ChangeDescription"] = c.ChangeDescription ?? string.Empty,
            ["Contract.StartDate"] = Date(c.StartDate),
            ["Contract.EndDate"] = Date(c.EndDate),
            ["Contract.Nights"] = (c.EndDate.DayNumber - c.StartDate.DayNumber).ToString(CultureInfo.InvariantCulture),
            ["Contract.ReservationType"] = c.ReservationType.ToString(),
            ["Contract.CancellationPolicy"] = c.CancellationPolicy.ToString(),
            ["Contract.PaymentMethod"] = c.PaymentMethod.ToString(),
            // Notes are rich text (HTML) in the app; the signing document needs plain text, not tags like <p>.
            ["Contract.Notes"] = HtmlText.FromRichText(c.Notes),
            ["Contract.PoNumber"] = c.DirectBillPoNumber ?? string.Empty,
            ["Contract.ConfirmationNumber"] = c.ConfirmationNumber ?? string.Empty,
            ["DisasterResponse.Number"] = c.DisasterResponse?.DroNumber ?? string.Empty,
            ["DisasterResponse.Name"] = c.DisasterResponse?.Name ?? string.Empty,
            ["Hotel.Name"] = hotel?.Name ?? string.Empty,
            ["Hotel.AddressLine1"] = hotel?.AddressLine1 ?? string.Empty,
            ["Hotel.AddressLine2"] = hotel?.AddressLine2 ?? string.Empty,
            ["Hotel.CityStateZip"] = cityLine,
            ["Hotel.City"] = hotel?.City ?? string.Empty,
            ["Hotel.State"] = hotel?.StateCode ?? string.Empty,
            ["Hotel.ZipCode"] = hotel?.ZipCode ?? string.Empty,
            ["Hotel.ContactName"] = hotel?.ContactName ?? string.Empty,
            ["Hotel.ContactEmail"] = hotel?.ContactEmail ?? string.Empty,
            ["Hotel.ContactPhone"] = hotel?.ContactPhone ?? string.Empty,
            ["Rooms.Single.Count"] = c.SingleRoomCount.ToString(CultureInfo.InvariantCulture),
            ["Rooms.Double.Count"] = c.DoubleRoomCount.ToString(CultureInfo.InvariantCulture),
            ["Rooms.Ada.Count"] = c.AdaRoomCount.ToString(CultureInfo.InvariantCulture),
            ["Rooms.Conference.Count"] = c.ConferenceRoomCount.ToString(CultureInfo.InvariantCulture),
            ["Rooms.Single.Rate"] = Money(c.SingleRoomRate),
            ["Rooms.Double.Rate"] = Money(c.DoubleRoomRate),
            ["Rooms.Ada.Rate"] = Money(c.AdaRoomRate),
            ["Rooms.Conference.Rate"] = Money(c.ConferenceRoomRate),
            ["Fees.DailyPet"] = Money(c.DailyPetFee),
            ["Fees.OneTimePet"] = Money(c.OneTimePetFee),
            ["Fees.DailyParking"] = Money(c.DailyParkingFee),
            ["Fees.DailyTaxRate"] = Money(c.DailyTaxRate),
            ["Pets.Allowed"] = c.ArePetsAllowed ? "Yes" : "No",
        };
        var nights = Math.Max(1, c.EndDate.DayNumber - c.StartDate.DayNumber);
        var pets = c.ArePetsAllowed;
        // Per-night room cost: each room type's count x (rate + its daily tax). A room type's tax is its own override if set, else the
        // contract's daily tax rate, plus every additional tax (city, state, local, ...).
        var roomsPerNight = ContractTaxes.RoomsPerNight(c);
        var total = roomsPerNight * nights; // total contract value = the per-night cost times the contract's nights
        // A room type the contract doesn't have shows 0.00.
        string RateIfUsed(int count, decimal rate) => count > 0 ? Money(rate) : Money(0);
        var address = string.Join(", ", new[] { hotel?.AddressLine1, hotel?.AddressLine2, cityLine }.Where(s => !string.IsNullOrWhiteSpace(s)));
        var latestRequest = LatestRequestId(c);
        // The same request as RequestId. The part after the dot must stay unique: templates may use it alone (see SigningValueMatcher).
        var request = LatestRequest(c);
        values["LodgingRequest.RequestType"] = request?.ActionType ?? string.Empty;
        values["LodgingRequest.RequestDate"] = request is null ? string.Empty : Date(request.RequestDate);
        values["LodgingRequest.RequestorName"] = request?.RequestorName ?? string.Empty;
        values["LodgingRequest.RequestorEmail"] = request?.RequestorEmail ?? string.Empty;
        values["LodgingRequest.StaffRequestNumber"] = request?.StaffRequestNumber ?? string.Empty;
        values["LodgingRequest.RequestNotes"] = HtmlText.FromRichText(request?.Notes);
        var direct = c.PaymentMethod == PaymentMethod.DirectBill;

        // The names the contract templates use, exactly as they spell them.
        values["SingleRoomCount"] = c.SingleRoomCount.ToString(CultureInfo.InvariantCulture);
        values["DoubleRoomCount"] = c.DoubleRoomCount.ToString(CultureInfo.InvariantCulture);
        values["AdaRoomCount"] = c.AdaRoomCount.ToString(CultureInfo.InvariantCulture);
        values["ConferenceRoomCount"] = c.ConferenceRoomCount.ToString(CultureInfo.InvariantCulture);
        values["SingleRoomRate"] = RateIfUsed(c.SingleRoomCount, c.SingleRoomRate);
        values["DoubleRoomRate"] = RateIfUsed(c.DoubleRoomCount, c.DoubleRoomRate);
        values["AdaRoomRate"] = RateIfUsed(c.AdaRoomCount, c.AdaRoomRate);
        values["ConferenceRoomRate"] = RateIfUsed(c.ConferenceRoomCount, c.ConferenceRoomRate);
        values["HotelAddress"] = address;
        values["DRONbr"] = c.DisasterResponse?.DroNumber ?? string.Empty;
        values["RequestId"] = latestRequest;
        values["ContractNbr"] = originalRequestId ?? OriginalRequestId(c.LodgingRequests) ?? string.Empty; // the initial lodging request id, also on an amendment
        values["PetFees"] = Money(pets ? c.DailyPetFee : 0);
        values["OneTimePetFee"] = Money(pets ? c.OneTimePetFee : 0);
        values["ParkingFees"] = Money(c.DailyParkingFee);
        values["TotalContractValue"] = Money(total);
        values["DirectBilling"] = direct ? "Yes" : "No";
        values["CreditCardBilling"] = paidByCard ?? !direct ? "Yes" : "No";
        values["NbrNightDonated"] = c.DonatedRoomsCount.ToString(CultureInfo.InvariantCulture);
        var incidentals = c.RedCrossResponsibleForIncidentals ? "will" : "will not"; // the template dropdown options
        values["RedCrossAccountableForIncidentalValue"] = incidentals;  // the merge field
        values["RedCrossAccountableForIncidental"] = incidentals;       // the field's own name
        values["NbrContractWeeks"] = nights.ToString(CultureInfo.InvariantCulture); // despite the name, the template wants the number of nights
        // Each room type's daily tax (its override or the contract rate, plus additional taxes); no tax at all = exempt.
        // A room type the contract doesn't have carries no tax, matching its 0.00 rate.
        int Rooms(RoomType type) => type switch
        {
            RoomType.Single => c.SingleRoomCount,
            RoomType.Double => c.DoubleRoomCount,
            RoomType.Ada => c.AdaRoomCount,
            _ => c.ConferenceRoomCount,
        };
        decimal Tax(RoomType type) => Rooms(type) > 0 ? ContractTaxes.DailyTax(c, type) : 0;
        string Status(RoomType type) => Tax(type) == 0 ? "tax exempt" : "plus tax"; // the template dropdown options
        string TaxAmount(RoomType type) => Money(Tax(type));
        values["SingleTaxExempt"] = Status(RoomType.Single);
        values["SingleRoomTaxStatus"] = Status(RoomType.Single);
        values["DoubleRoomTaxStatus"] = Status(RoomType.Double);
        values["AdaRoomTaxStatus"] = Status(RoomType.Ada);
        values["ConferenceRoomTaxStatus"] = Status(RoomType.Conference);
        values["SingleRoomTaxAmount"] = TaxAmount(RoomType.Single);
        values["DoubleRoomTaxAmount"] = TaxAmount(RoomType.Double);
        values["AdaRoomTaxAmount"] = TaxAmount(RoomType.Ada);
        values["ConferenceRoomTaxAmount"] = TaxAmount(RoomType.Conference);

        values["AdditionalNotes"] = additionalNotes?.Trim() ?? string.Empty; // typed by the admin when generating

        // Amendments, named exactly as the amendment template spells them. Cancelled rooms are what the previous version had minus what
        // this one has; extension rooms are the rooms on this version (what the contract's hotel tab shows).
        if (previous is not null)
        {
            var cancelled = (Single: Math.Max(0, previous.SingleRoomCount - c.SingleRoomCount), Double: Math.Max(0, previous.DoubleRoomCount - c.DoubleRoomCount),
                Ada: Math.Max(0, previous.AdaRoomCount - c.AdaRoomCount), Conference: Math.Max(0, previous.ConferenceRoomCount - c.ConferenceRoomCount));
            var action = c.LodgingRequests.OrderByDescending(l => l.RequestDate).ThenByDescending(l => l.Id).FirstOrDefault()?.ActionType;
            var isCancellation = action == LodgingRequestActionType.Cancellation;
            var isExtension = action == LodgingRequestActionType.Extension;
            var cancelledTotal = cancelled.Single + cancelled.Double + cancelled.Ada + cancelled.Conference;
            var currentTotal = c.SingleRoomCount + c.DoubleRoomCount + c.AdaRoomCount + c.ConferenceRoomCount;
            var previousTotal = previous.SingleRoomCount + previous.DoubleRoomCount + previous.AdaRoomCount + previous.ConferenceRoomCount;
            // "All Rooms" when every room is cancelled / extended, otherwise "Only Rooms" plus the spelled-out text.
            var allCancelled = isCancellation && cancelledTotal > 0 && currentTotal == 0 && previousTotal > 0;
            var partCancelled = isCancellation && cancelledTotal > 0 && !allCancelled;
            var allExtended = isExtension && currentTotal > 0 && c.SingleRoomCount >= previous.SingleRoomCount && c.DoubleRoomCount >= previous.DoubleRoomCount
                && c.AdaRoomCount >= previous.AdaRoomCount && c.ConferenceRoomCount >= previous.ConferenceRoomCount;
            var partExtended = isExtension && currentTotal > 0 && !allExtended;
            string YesNo(bool v) => v ? "Yes" : "No";
            values["IsCancellation"] = YesNo(isCancellation);
            values["IsCancellAllRooms"] = YesNo(allCancelled);   // (sic) the template's spelling
            values["IsPartialCancellation"] = YesNo(partCancelled);
            values["IsExtension"] = YesNo(isExtension);
            values["IsExtendAllRooms"] = YesNo(allExtended);
            values["IsPartialExtension"] = YesNo(partExtended);
            const string None = "N/A"; // what the template shows when there is nothing for that line
            values["CancelRooms"] = partCancelled ? Spelled(cancelled.Single, cancelled.Double, cancelled.Ada, cancelled.Conference) : None;
            values["CancelRoomsDate"] = None;      // no rule for these two dates yet, so they read N/A until there is one
            values["ExtensionRooms"] = partExtended ? Spelled(c.SingleRoomCount, c.DoubleRoomCount, c.AdaRoomCount, c.ConferenceRoomCount) : None;
            values["ExtensionRoomsDate"] = None;
        }
        values["AmmendedContractNbr"] = latestRequest;   // (sic) the amendment's own request id
        values["ContractEffectiveDate"] = Date(c.StartDate);

        // PandaDoc can only fill a dropdown/checkbox by a merge field, and the template's merge fields are the field's id + "Value"
        // (e.g. ConferenceRoomTaxStatusValue), so each of these is also sent under that name.
        foreach (var name in new[] { "SingleRoomTaxStatus", "DoubleRoomTaxStatus", "AdaRoomTaxStatus", "ConferenceRoomTaxStatus", "IsCancellation",
                     "IsExtension", "IsExtendAllRooms", "IsPartialExtension", "IsCancellAllRooms", "IsPartialCancellation" })
            if (values.TryGetValue(name, out var v)) values[name + "Value"] = v;

        return values;
    }


    /// <summary>Room counts as a sentence fragment, e.g. "3 Single Rooms, 2 Double Rooms and 1 Conference room"; room types with none are left out.</summary>
    public static string Spelled(int single, int dbl, int ada, int conference)
    {
        var parts = new List<string>();
        void Add(int n, string type) { if (n > 0) parts.Add($"{n} {type} {(n == 1 ? "room" : "Rooms")}"); }
        Add(single, "Single"); Add(dbl, "Double"); Add(ada, "ADA"); Add(conference, "Conference");
        return parts.Count switch
        {
            0 => "No rooms",
            1 => parts[0],
            _ => $"{string.Join(", ", parts.Take(parts.Count - 1))} and {parts[^1]}",
        };
    }

    /// <summary>The "New" request that originally established a contract, else the earliest request.</summary>
    public static string? OriginalRequestId(IEnumerable<LodgingRequest> requests)
    {
        var all = requests.ToList();
        return all.Where(l => l.ActionType == LodgingRequestActionType.New).OrderBy(l => l.RequestDate).ThenBy(l => l.Id).FirstOrDefault()?.RequestId
            ?? all.OrderBy(l => l.RequestDate).ThenBy(l => l.Id).FirstOrDefault()?.RequestId;
    }

    /// <summary>The request id on this contract version: the newest lodging request attached to it (an amendment's own request for v1+).</summary>
    public static string LatestRequestId(Contract c) => LatestRequest(c)?.RequestId ?? string.Empty;

    private static LodgingRequest? LatestRequest(Contract c) =>
        c.LodgingRequests.OrderByDescending(l => l.RequestDate).ThenByDescending(l => l.Id).FirstOrDefault();

    /// <summary>The document name shown in the signing tool: "Contract for Emergency Disaster Lodging {Request Id}", with "Amendment" for an amendment.</summary>
    public static string DocumentName(Contract c) =>
        $"Contract for Emergency Disaster Lodging{(c.Version > 0 ? " Amendment" : string.Empty)} {LatestRequestId(c)}".Trim();
}
