namespace LodgingOps.Application.Mapping;

/// <summary>An app value as an admin sees it when mapping a template field.</summary>
public record SigningValue(string Name, string Label, string Group);

/// <summary>
/// The app values offered when mapping a template's fields, grouped by where they come from. <see cref="ContractSigningTokens"/> fills
/// them; it also knows other spellings of the same values for templates that already use them, which are not repeated here.
/// </summary>
public static class SigningValueCatalog
{
    private const string Contract = "Contract";
    private const string ContractHotel = "Contract Hotel";
    private const string Hotel = "Hotel";
    private const string Request = "Lodging Request";
    private const string Disaster = "Disaster Response";
    private const string Amendment = "Amendment";

    public static readonly IReadOnlyList<SigningValue> All =
    [
        new("Contract.Id", "Contract Id", Contract),
        new("Contract.Version", "Version", Contract),
        new("ContractNbr", "Contract number (first request ID)", Contract),
        new("Contract.StartDate", "Start date", Contract),
        new("Contract.EndDate", "End date", Contract),
        new("Contract.Nights", "Number of nights", Contract),
        new("Contract.ReservationType", "Reservation type", Contract),
        new("Contract.CancellationPolicy", "Cancellation policy", Contract),
        new("Contract.PaymentMethod", "Payment method", Contract),
        new("DirectBilling", "Direct bill (Yes/No)", Contract),
        new("CreditCardBilling", "Credit card (Yes/No)", Contract),
        new("Contract.PoNumber", "PO number", Contract),
        new("Contract.ConfirmationNumber", "Confirmation number", Contract),
        new("TotalContractValue", "Total contract value", Contract),
        new("RedCrossAccountableForIncidental", "Red Cross responsible for incidentals (will / will not)", Contract),
        new("Contract.Notes", "Contract notes", Contract),
        new("AdditionalNotes", "Additional notes (typed when generating)", Contract),

        new("SingleRoomCount", "Single rooms", ContractHotel),
        new("SingleRoomRate", "Single room rate", ContractHotel),
        new("SingleRoomTaxStatus", "Single room tax status", ContractHotel),
        new("SingleRoomTaxAmount", "Single room daily tax", ContractHotel),
        new("DoubleRoomCount", "Double rooms", ContractHotel),
        new("DoubleRoomRate", "Double room rate", ContractHotel),
        new("DoubleRoomTaxStatus", "Double room tax status", ContractHotel),
        new("DoubleRoomTaxAmount", "Double room daily tax", ContractHotel),
        new("AdaRoomCount", "ADA rooms", ContractHotel),
        new("AdaRoomRate", "ADA room rate", ContractHotel),
        new("AdaRoomTaxStatus", "ADA room tax status", ContractHotel),
        new("AdaRoomTaxAmount", "ADA room daily tax", ContractHotel),
        new("ConferenceRoomCount", "Conference rooms", ContractHotel),
        new("ConferenceRoomRate", "Conference room rate", ContractHotel),
        new("ConferenceRoomTaxStatus", "Conference room tax status", ContractHotel),
        new("ConferenceRoomTaxAmount", "Conference room daily tax", ContractHotel),
        new("NbrNightDonated", "Donated rooms", ContractHotel),
        new("Fees.DailyTaxRate", "Daily tax rate", ContractHotel),
        new("Pets.Allowed", "Pets allowed (Yes/No)", ContractHotel),
        new("PetFees", "Daily pet fee", ContractHotel),
        new("OneTimePetFee", "One-time pet fee", ContractHotel),
        new("ParkingFees", "Daily parking fee", ContractHotel),

        new("Hotel.Name", "Hotel name", Hotel),
        new("HotelAddress", "Full address", Hotel),
        new("Hotel.AddressLine1", "Address line 1", Hotel),
        new("Hotel.AddressLine2", "Address line 2", Hotel),
        new("Hotel.CityStateZip", "City, state and ZIP", Hotel),
        new("Hotel.City", "City", Hotel),
        new("Hotel.State", "State", Hotel),
        new("Hotel.ZipCode", "ZIP code", Hotel),
        new("Hotel.ContactName", "Contact name", Hotel),
        new("Hotel.ContactEmail", "Contact email", Hotel),
        new("Hotel.ContactPhone", "Contact phone", Hotel),

        new("RequestId", "Request ID", Request),
        new("LodgingRequest.RequestType", "Request type", Request),
        new("LodgingRequest.RequestDate", "Request date", Request),
        new("LodgingRequest.RequestorName", "Requestor name", Request),
        new("LodgingRequest.RequestorEmail", "Requestor email", Request),
        new("LodgingRequest.StaffRequestNumber", "Staff request number", Request),
        new("LodgingRequest.RequestNotes", "Request notes", Request),

        new("DisasterResponse.Number", "DRO number", Disaster),
        new("DisasterResponse.Name", "Disaster Response name", Disaster),

        new("Contract.ChangeDescription", "Change description", Amendment),
        new("AmmendedContractNbr", "Amendment request ID", Amendment),
        new("ContractEffectiveDate", "Effective date", Amendment),
        new("IsCancellation", "Is a cancellation (Yes/No)", Amendment),
        new("IsCancellAllRooms", "Cancels all rooms (Yes/No)", Amendment),
        new("IsPartialCancellation", "Cancels some rooms (Yes/No)", Amendment),
        new("CancelRooms", "Rooms cancelled", Amendment),
        new("IsExtension", "Is an extension (Yes/No)", Amendment),
        new("IsExtendAllRooms", "Extends all rooms (Yes/No)", Amendment),
        new("IsPartialExtension", "Extends some rooms (Yes/No)", Amendment),
        new("ExtensionRooms", "Rooms extended", Amendment),
    ];
}
