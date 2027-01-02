using LodgingOps.Domain.Common;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// A hotel contract. Folds in the legacy app's 1:1 ContractHotel fields
/// (rates, room counts, cancellation policy, payment) directly, since that
/// list never held more than one row per contract in practice.
///
/// Amendments are stored as new rows in Contracts with the same ContractId
/// and an incremented Version.
/// </summary>
public class Contract : AuditableEntity
{
    /// <summary>Deleted from the app but kept, so an admin can view and restore it. Hidden records are left out of every screen and list.</summary>
    public bool IsHidden { get; set; }
    public DateTime? HiddenAtUtc { get; set; }
    public string? HiddenBy { get; set; }
    /// <summary>Stable, human-facing contract identifier (matches the legacy app's "Contract Id" field). Unique, immutable once assigned.</summary>
    public int ContractId { get; set; }

    /// <summary>The original contract is version 0; each amendment increases it by one.</summary>
    public int Version { get; set; }

    /// <summary>Reason this version differs from the prior contract version.</summary>
    public string? ChangeDescription { get; set; }

    public int DisasterResponseId { get; set; }
    public DisasterResponse? DisasterResponse { get; set; }

    public int HotelId { get; set; }
    public Hotel? Hotel { get; set; }

    public string ReservationType { get; set; } = Enums.ReservationType.Client;

    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }

    public int SingleRoomCount { get; set; }
    public int DoubleRoomCount { get; set; }
    public int AdaRoomCount { get; set; }
    public int ConferenceRoomCount { get; set; }

    public decimal SingleRoomRate { get; set; }
    public decimal DoubleRoomRate { get; set; }
    public decimal AdaRoomRate { get; set; }
    public decimal ConferenceRoomRate { get; set; }

    public string CancellationPolicy { get; set; } = Enums.CancellationPolicy.Hours24;

    public string PaymentMethod { get; set; } = Enums.PaymentMethod.DirectBill;
    public string? CardLastFour { get; set; }
    public decimal? CardFundedAmount { get; set; }

    /// <summary>Purchase order number for Direct Bill; empty for any other payment method.</summary>
    public string? DirectBillPoNumber { get; set; }

    /// <summary>The hotel's confirmation number for this contract.</summary>
    public string? ConfirmationNumber { get; set; }

    public decimal DailyPetFee { get; set; }
    public decimal OneTimePetFee { get; set; }
    public decimal DailyParkingFee { get; set; }
    public bool ArePetsAllowed { get; set; }
    public decimal DailyTaxRate { get; set; }

    /// <summary>Rooms the hotel donates (no charge); informational count.</summary>
    public int DonatedRoomsCount { get; set; }

    /// <summary>True when the Red Cross, not the guest, is responsible for incidental charges.</summary>
    public bool RedCrossResponsibleForIncidentals { get; set; }

    /// <summary>Daily tax per night for one room of that type; null = use <see cref="DailyTaxRate"/> (0 when none is entered).</summary>
    public decimal? SingleRoomDailyTax { get; set; }
    public decimal? DoubleRoomDailyTax { get; set; }
    public decimal? AdaRoomDailyTax { get; set; }
    public decimal? ConferenceRoomDailyTax { get; set; }

    public ContractStatus Status { get; set; } = ContractStatus.Draft;

    /// <summary>When the hotel and the Red Cross signed. Both are set together (the contract is then Executed) or neither.</summary>
    public DateOnly? HotelSignedDate { get; set; }
    public DateOnly? RedCrossSignedDate { get; set; }

    /// <summary>The signing tool's id for this contract's document.</summary>
    public string? EnvelopeId { get; set; }

    /// <summary>The tool that holds the document (see <see cref="SigningProviders"/>), so it is still found after the Signing Provider setting changes.</summary>
    public string? SigningProvider { get; set; }

    /// <summary>The signing tool's last-seen status for the document (e.g. "draft", "sent", "completed"); null until checked or when there is no document. Once "completed" it is no longer re-checked.</summary>
    public string? SigningStatus { get; set; }

    /// <summary>When <see cref="SigningStatus"/> was last read from the signing tool.</summary>
    public DateTime? SigningStatusCheckedAtUtc { get; set; }
    public string? SignedDocumentPath { get; set; }
    public string? ErrorMessage { get; set; }

    public string? Notes { get; set; }

    /// <summary>Requests whose primary Contract (<see cref="LodgingRequest.ContractId"/>) is this one.</summary>
    public List<LodgingRequest> LodgingRequests { get; set; } = [];

    /// <summary>Requests also attached to this Contract while their primary Contract is a different one.</summary>
    public List<ContractLodgingRequest> AdditionalLodgingRequests { get; set; } = [];

    /// <summary>Every request attached to this Contract: those it is primary for, then the additional ones (needs both navigations loaded).</summary>
    [System.ComponentModel.DataAnnotations.Schema.NotMapped]
    public IEnumerable<LodgingRequest> AllLodgingRequests =>
        LodgingRequests.Concat(AdditionalLodgingRequests.Select(a => a.LodgingRequest).OfType<LodgingRequest>()
            .Where(l => LodgingRequests.All(p => p.Id != l.Id)));

    public List<ContractAmendment> Amendments { get; set; } = [];
    public List<ContractDocument> Documents { get; set; } = [];
    public List<ContractLink> Links { get; set; } = [];

    /// <summary>Extra daily taxes (city, state, local, ...) added to every room type's daily tax.</summary>
    public List<ContractTax> AdditionalTaxes { get; set; } = [];

    /// <summary>Optimistic concurrency token: a save made from an older copy of the row is rejected instead of overwriting newer changes.</summary>
    public byte[] RowVersion { get; set; } = [];

    /// <summary>
    /// Starts the next version of this contract: same Contract Id, every commercial term copied (rates, rooms, fees, taxes,
    /// payment, notes) and the status carried over. Dates, room counts, description and links to requests are left for the
    /// caller to set. Signing state, documents and links belong to the version they were made on and are not copied.
    /// Keeping the copy here means a new Contract column only has to be added in one place.
    /// </summary>
    public Contract CreateNextVersion(int version) => new()
    {
        ContractId = ContractId,
        Version = version,
        DisasterResponseId = DisasterResponseId,
        DisasterResponse = DisasterResponse,
        HotelId = HotelId,
        Hotel = Hotel,
        ReservationType = ReservationType,
        StartDate = StartDate,
        EndDate = EndDate,
        SingleRoomCount = SingleRoomCount,
        DoubleRoomCount = DoubleRoomCount,
        AdaRoomCount = AdaRoomCount,
        ConferenceRoomCount = ConferenceRoomCount,
        SingleRoomRate = SingleRoomRate,
        DoubleRoomRate = DoubleRoomRate,
        AdaRoomRate = AdaRoomRate,
        ConferenceRoomRate = ConferenceRoomRate,
        CancellationPolicy = CancellationPolicy,
        PaymentMethod = PaymentMethod,
        CardLastFour = CardLastFour,
        CardFundedAmount = CardFundedAmount,
        DirectBillPoNumber = DirectBillPoNumber,
        ConfirmationNumber = ConfirmationNumber,
        DailyPetFee = DailyPetFee,
        OneTimePetFee = OneTimePetFee,
        DailyParkingFee = DailyParkingFee,
        ArePetsAllowed = ArePetsAllowed,
        DailyTaxRate = DailyTaxRate,
        DonatedRoomsCount = DonatedRoomsCount,
        RedCrossResponsibleForIncidentals = RedCrossResponsibleForIncidentals,
        SingleRoomDailyTax = SingleRoomDailyTax,
        DoubleRoomDailyTax = DoubleRoomDailyTax,
        AdaRoomDailyTax = AdaRoomDailyTax,
        ConferenceRoomDailyTax = ConferenceRoomDailyTax,
        AdditionalTaxes = AdditionalTaxes.Select(t => new ContractTax { TaxTypeId = t.TaxTypeId, Amount = t.Amount }).ToList(),
        Status = Status,
        Notes = Notes,
    };
}

/// <summary>
/// A Lodging Request attached to a Contract other than its primary one. A request can be on several Contracts; the first it
/// was attached to stays on <see cref="LodgingRequest.ContractId"/> (used by the grid and reports) and any others are rows here.
/// The rooms assigned to the request from this Contract are kept on the link.
/// </summary>
public class ContractLodgingRequest : AuditableEntity
{
    public int ContractId { get; set; }
    public Contract? Contract { get; set; }

    public int LodgingRequestId { get; set; }
    public LodgingRequest? LodgingRequest { get; set; }

    public int NumberSingleRoomsAssigned { get; set; }
    public int NumberDoubleRoomsAssigned { get; set; }
    public int NumberAdaRoomsAssigned { get; set; }
    public int NumberConferenceRoomsAssigned { get; set; }
}

/// <summary>An uploaded file (PDF/DOC/DOCX/XLSX/PNG) attached to a Contract — ported from the legacy ContractDetailsScreen's Documents uploader.</summary>
public class ContractDocument : AuditableEntity
{
    public int ContractId { get; set; }
    public Contract? Contract { get; set; }

    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }

    /// <summary>Path relative to the configured storage root — never a client-facing URL.</summary>
    public string StoragePath { get; set; } = string.Empty;

    /// <summary>Visible and downloadable by Admins only.</summary>
    public bool AdminOnly { get; set; }

    /// <summary>One of <see cref="DocumentCategory.All"/>.</summary>
    public string Category { get; set; } = DocumentCategory.Contract;
}

/// <summary>What a Contract document is.</summary>
public static class DocumentCategory
{
    public const string Contract = "Contract";
    public const int MaxLength = 30;
    public static readonly IReadOnlyList<string> All = [Contract, "Amendment", "Folio", "Invoice", "Receipt", "Reservation report", "Other"];
}

/// <summary>A named external link attached to a Contract — ported from the legacy ContractDetailsScreen's Links list.</summary>
public class ContractLink : AuditableEntity
{
    public int ContractId { get; set; }
    public Contract? Contract { get; set; }

    public string Name { get; set; } = string.Empty;
    public string Url { get; set; } = string.Empty;

    /// <summary>Visible to Admins only.</summary>
    public bool AdminOnly { get; set; }
}

/// <summary>An additional daily tax on a Contract: a tax type from the TaxType lookup and a flat amount per room per night.</summary>
public class ContractTax : AuditableEntity
{
    public int ContractId { get; set; }
    public Contract? Contract { get; set; }

    /// <summary>The <see cref="LookupValue"/> (category TaxType) naming this tax, e.g. City, State, Local.</summary>
    public int TaxTypeId { get; set; }
    public LookupValue? TaxType { get; set; }

    public decimal Amount { get; set; }
}
