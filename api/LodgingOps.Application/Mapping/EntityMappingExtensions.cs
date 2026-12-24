using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Mapping;

public static class EntityMappingExtensions
{
    // "{DroNumber} — {Name}", matching the legacy grids' "Disaster Response" column (their computed FullName).
    private static string? DrFullName(DisasterResponse? d) => d is null ? null : $"{d.DroNumber} — {d.Name}";

    // Ports the legacy GetActiveContracts/GetInactiveContracts/GetArchivedContracts split
    // (date range + parent DR status), independent of ContractStatus (the e-signature lifecycle).
    // Shared with ContractAmendment, which has its own date range (and therefore its own
    // Availability) once it's a "version" distinct from the Contract's current dates.
    private static ContractAvailability ComputeAvailability(DateOnly startDate, DateOnly endDate, DisasterResponseStatus? drStatus)
    {
        if (drStatus == DisasterResponseStatus.Closed)
            return ContractAvailability.Archived;

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        return startDate <= today && today <= endDate
            ? ContractAvailability.Active
            : ContractAvailability.Inactive;
    }

    /// <summary>The row version as the base64 text the browser sends back with its edit (null when the row has none yet).</summary>
    private static string? RowVersionOf(byte[]? rowVersion) => rowVersion is { Length: > 0 } ? Convert.ToBase64String(rowVersion) : null;

    private static ContractAvailability ComputeAvailability(Contract c) =>
        ComputeAvailability(c.StartDate, c.EndDate, c.DisasterResponse?.Status);

    public static DisasterResponseDto ToDto(this DisasterResponse d) => new(
        d.Id, d.Name, d.DrNumber, d.FiscalYear, d.DroNumber, d.Status,
        d.CreatedAtUtc, d.CreatedBy, d.ModifiedAtUtc, d.ModifiedBy,
        d.FeatureFlags.Select(f => new FeatureFlagDto(f.Id, f.FeatureKey, f.IsEnabled)).ToList(),
        d.AllowStaffRequests, d.AllowClientRequests, d.Users.Count, RowVersionOf(d.RowVersion));

    public static HotelDto ToDto(this Hotel h) => new(
        h.Id, h.Name, h.AddressLine1, h.AddressLine2, h.City, h.StateCode, h.ZipCode,
        h.ContactName, h.ContactPhone, h.ContactEmail, h.ArePetsAllowed, h.Notes,
        h.DefaultSingleRoomCount, h.DefaultDoubleRoomCount, h.DefaultAdaRoomCount,
        h.DefaultConferenceRoomCount, h.DefaultPaymentMethod, h.DefaultCancellationPolicy, h.Latitude, h.Longitude,
        h.CreatedAtUtc, h.CreatedBy, h.ModifiedAtUtc, h.ModifiedBy, RowVersionOf(h.RowVersion));

    public static ClientDto ToDto(this Client c) => new(
        c.Id, c.DisasterResponseId, DrFullName(c.DisasterResponse),
        c.LodgingRequests.OrderBy(l => l.RequestDate).FirstOrDefault()?.RequestId,
        c.FirstName, c.LastName, c.Status,
        c.Notes, c.CheckInDate, c.CheckOutDate, c.LockoutDate, c.LockoutReason, c.RoomNumber,
        c.NumberOfPeople, c.NumberOfVehicles, c.NumberOfPets, c.PetTypes, c.OtherPetType, c.CurrentLocation,
        c.RcCareCaseNumber, c.NeedsAdaRoom, c.LengthOfStayDays, c.NumberOfRooms,
        c.CreatedAtUtc, c.CreatedBy, c.ModifiedAtUtc, c.ModifiedBy, RowVersionOf(c.RowVersion));

    public static LodgingRequestDto ToDto(this LodgingRequest l) => new(
        l.Id, l.RequestId, l.DisasterResponseId, DrFullName(l.DisasterResponse), l.ClientId,
        l.Client is null ? null : $"{l.Client.LastName}, {l.Client.FirstName}",
        l.RequestorEmail, l.RequestDate, l.ActionType, l.Status, l.Notes,
        l.HotelId, l.Hotel?.Name, l.ContractId,
        l.NumberSingleRoomsAssigned, l.NumberDoubleRoomsAssigned, l.NumberAdaRoomsAssigned, l.NumberConferenceRoomsAssigned,
        l.NumberOfPeople, l.NumberOfRooms, l.NeedsAdaRoom,
        l.LengthOfStayDays, l.StaffRequestNumber, l.StaffRoomsNeeded, l.StaffAdaRoomsNeeded,
        l.IncludeOnReservationReport, l.CreatedAtUtc, l.CreatedBy, l.ModifiedAtUtc, l.ModifiedBy, RowVersionOf(l.RowVersion), l.RequestorName, l.StaffConferenceRoomsNeeded);

    // The "New" request that originally established the contract, not just
    // whichever request happens to be chronologically earliest — a later
    // CheckOut/Modification etc. on another request tied to the same contract
    // can have an earlier RequestDate than the original New request did.
    private static string? OriginalRequestId(Contract c) =>
        c.AllLodgingRequests.Where(l => l.ActionType == LodgingRequestActionType.New)
            .OrderBy(l => l.RequestDate).ThenBy(l => l.Id).FirstOrDefault()?.RequestId
        ?? c.AllLodgingRequests.OrderBy(l => l.RequestDate).ThenBy(l => l.Id).FirstOrDefault()?.RequestId;

    /// <param name="includeAdminOnly">False hides admin-only documents and links (anyone who is not an Admin).</param>
    public static ContractDto ToDto(this Contract c, bool includeAdminOnly = true) => new(
        c.Id, c.ContractId, c.Version, c.ChangeDescription, c.DisasterResponseId, c.HotelId, c.Hotel?.Name, c.AllLodgingRequests.Count(),
        c.AllLodgingRequests.Select(l => l.Id).ToList(),
        c.AllLodgingRequests.OrderByDescending(l => l.RequestDate).ThenByDescending(l => l.Id).FirstOrDefault()?.RequestId,
        OriginalRequestId(c),
        c.AllLodgingRequests.Where(l => !string.IsNullOrWhiteSpace(l.StaffRequestNumber)).Select(l => l.StaffRequestNumber!.Trim())
            .Distinct().Order(StringComparer.OrdinalIgnoreCase).ToList(),
        ComputeAvailability(c), c.ReservationType,
        c.StartDate, c.EndDate, c.SingleRoomCount, c.DoubleRoomCount, c.AdaRoomCount, c.ConferenceRoomCount,
        c.SingleRoomRate, c.DoubleRoomRate, c.AdaRoomRate, c.ConferenceRoomRate, c.CancellationPolicy,
        c.PaymentMethod, c.CardLastFour, c.CardFundedAmount, c.DailyPetFee, c.OneTimePetFee,
        c.DailyParkingFee, c.ArePetsAllowed, c.DailyTaxRate, c.Status, c.EnvelopeId, c.SignedDocumentPath,
        c.ErrorMessage, c.Notes, c.CreatedAtUtc, c.CreatedBy, c.ModifiedAtUtc, c.ModifiedBy,
        c.Amendments.Select(a => a.ToDto()).ToList(),
        c.Documents.Where(d => includeAdminOnly || !d.AdminOnly).Select(d => d.ToDto()).ToList(),
        c.Links.Where(l => includeAdminOnly || !l.AdminOnly).Select(l => l.ToDto()).ToList(),
        c.SingleRoomDailyTax, c.DoubleRoomDailyTax, c.AdaRoomDailyTax, c.ConferenceRoomDailyTax,
        c.AdditionalTaxes.OrderBy(t => t.TaxType?.SortOrder).ThenBy(t => t.Id).Select(t => new ContractTaxDto(t.TaxTypeId, t.TaxType?.Name ?? string.Empty, t.Amount)).ToList(),
        c.DonatedRoomsCount, c.RedCrossResponsibleForIncidentals, c.SigningStatus, c.SigningStatusCheckedAtUtc, RowVersionOf(c.RowVersion),
        c.DirectBillPoNumber, c.ConfirmationNumber, c.HotelSignedDate, c.RedCrossSignedDate);

    public static ContractAmendmentDto ToDto(this ContractAmendment a) => new(
        a.Id, a.ContractId, a.Sequence, a.AmendmentId, a.LodgingRequestId, a.LodgingRequest?.RequestId,
        a.ChangeDescription, a.StartDate, a.EndDate,
        ComputeAvailability(a.StartDate, a.EndDate, a.Contract?.DisasterResponse?.Status),
        a.Status, a.EnvelopeId, a.SignedDocumentPath, a.ErrorMessage,
        a.CreatedAtUtc, a.CreatedBy);

    public static ContractDocumentDto ToDto(this ContractDocument d) => new(
        d.Id, d.ContractId, d.FileName, d.ContentType, d.SizeBytes, d.CreatedAtUtc, d.CreatedBy, d.AdminOnly, d.Category);

    public static ContractLinkDto ToDto(this ContractLink l) => new(
        l.Id, l.ContractId, l.Name, l.Url, l.CreatedAtUtc, l.CreatedBy, l.AdminOnly);
}
