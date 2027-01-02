using LodgingOps.Domain.Enums;

namespace LodgingOps.Application.Dtos;

public record ContractDto(
    int Id,
    int ContractId,
    int Version,
    string? ChangeDescription,
    int DisasterResponseId,
    int HotelId,
    string? HotelName,
    int LodgingRequestCount,
    List<int> LodgingRequestIds,
    string? VersionRequestId,
    // The earliest Lodging Request tied to this Contract (normally the original
    // "New" request). Amendments are displayed as "{OriginalRequestId}-A{n}".
    string? OriginalRequestId,
    // Distinct VCN numbers (StaffRequestNumber) of the Lodging Requests tied to this Contract; empty when none are staff requests.
    List<string> StaffRequestNumbers,
    ContractAvailability Availability,
    string ReservationType,
    DateOnly StartDate,
    DateOnly EndDate,
    int SingleRoomCount,
    int DoubleRoomCount,
    int AdaRoomCount,
    int ConferenceRoomCount,
    decimal SingleRoomRate,
    decimal DoubleRoomRate,
    decimal AdaRoomRate,
    decimal ConferenceRoomRate,
    string CancellationPolicy,
    string PaymentMethod,
    string? CardLastFour,
    decimal? CardFundedAmount,
    decimal DailyPetFee,
    decimal OneTimePetFee,
    decimal DailyParkingFee,
    bool ArePetsAllowed,
    decimal DailyTaxRate,
    ContractStatus Status,
    string? EnvelopeId,
    string? SignedDocumentPath,
    string? ErrorMessage,
    string? Notes,
    DateTime CreatedAtUtc,
    string CreatedBy,
    DateTime ModifiedAtUtc,
    string ModifiedBy,
    List<ContractAmendmentDto> Amendments,
    List<ContractDocumentDto> Documents,
    List<ContractLinkDto> Links,
    decimal? SingleRoomDailyTax = null,
    decimal? DoubleRoomDailyTax = null,
    decimal? AdaRoomDailyTax = null,
    decimal? ConferenceRoomDailyTax = null,
    List<ContractTaxDto>? AdditionalTaxes = null,
    int DonatedRoomsCount = 0,
    bool RedCrossResponsibleForIncidentals = false,
    string? SigningStatus = null,
    DateTime? SigningStatusCheckedAtUtc = null,
    string? RowVersion = null,
    string? DirectBillPoNumber = null,
    string? ConfirmationNumber = null,
    DateOnly? HotelSignedDate = null,
    DateOnly? RedCrossSignedDate = null);

/// <summary>An additional daily tax on a contract (city, state, local, ...): the TaxType lookup row and a flat amount per room per night.</summary>
public record ContractTaxDto(int TaxTypeId, string TaxTypeName, decimal Amount);

public record ContractTaxInputDto(int TaxTypeId, decimal Amount);

public record UpsertContractDto(
    int DisasterResponseId,
    int HotelId,
    string ReservationType,
    DateOnly StartDate,
    DateOnly EndDate,
    int SingleRoomCount,
    int DoubleRoomCount,
    int AdaRoomCount,
    int ConferenceRoomCount,
    decimal SingleRoomRate,
    decimal DoubleRoomRate,
    decimal AdaRoomRate,
    decimal ConferenceRoomRate,
    string CancellationPolicy,
    string PaymentMethod,
    string? CardLastFour,
    decimal? CardFundedAmount,
    decimal DailyPetFee,
    decimal OneTimePetFee,
    decimal DailyParkingFee,
    bool ArePetsAllowed,
    decimal DailyTaxRate,
    string? Notes,
    decimal? SingleRoomDailyTax = null,
    decimal? DoubleRoomDailyTax = null,
    decimal? AdaRoomDailyTax = null,
    decimal? ConferenceRoomDailyTax = null,
    List<ContractTaxInputDto>? AdditionalTaxes = null,
    int DonatedRoomsCount = 0,
    bool RedCrossResponsibleForIncidentals = false,
    string? RowVersion = null,
    string? DirectBillPoNumber = null,
    string? ConfirmationNumber = null);

public record ContractAmendmentDto(
    int Id,
    int ContractId,
    int Sequence,
    string AmendmentId,
    int LodgingRequestId,
    string? LodgingRequestDisplayId,
    string ChangeDescription,
    DateOnly StartDate,
    DateOnly EndDate,
    ContractAvailability Availability,
    ContractStatus Status,
    string? EnvelopeId,
    string? SignedDocumentPath,
    string? ErrorMessage,
    DateTime CreatedAtUtc,
    string CreatedBy);

public record CreateContractAmendmentDto(
    int? LodgingRequestId,
    string ChangeDescription,
    DateOnly StartDate,
    DateOnly EndDate,
    string ActionType = LodgingRequestActionType.Extension,
    bool GenerateNewRequestId = false,
    int RoomDeltaSingle = 0,
    int RoomDeltaDouble = 0,
    int RoomDeltaAda = 0,
    int RoomDeltaConference = 0,
    DateOnly? EffectiveDate = null,
    string? GeneratedRequestId = null,
    // The new version as the user left it on the unsaved contract screen; its dates, rooms, rates and terms win.
    UpsertContractDto? Edits = null);

public record AmendmentRequestIdPreviewDto(string RequestId, string TemplateRequestId);

/// <summary>Status/EnvelopeId are system-managed the same way Contract.Status
/// is (via its own actions) — only the description and date range are user-editable.</summary>
public record UpdateContractAmendmentDto(string ChangeDescription, DateOnly StartDate, DateOnly EndDate);

/// <summary>Admin-only (UC-3): builds the e-signature envelope and sends it.</summary>

/// <summary>Admin-only: creates the contract's document in the signing tool. With no template given, the one set up for this kind of contract is used.</summary>
/// <param name="TemplateId">A template by the signing tool's own id, whether or not it is set up in the app.</param>
/// <param name="ContractTemplateId">One of the templates set up on the Settings page; wins over <paramref name="TemplateId"/>.</param>
public record CreateSigningDocumentDto(string? TemplateId, string? Notes = null, int? ContractTemplateId = null);

/// <summary>Result of checking the signing tool: contracts looked up, skipped (no document yet, or already completed), and failed.</summary>
public record RefreshSigningStatusResultDto(int Checked, int Skipped, int Failed);

public record SigningTemplateDto(string Id, string Name);

/// <summary>One token or field on a template, and which app value fills it.</summary>
/// <param name="Type">The kind of field: "token", "text", "checkbox", "dropdown", "signature", ...</param>
/// <param name="Role">The recipient role that owns the field, if any.</param>
/// <param name="Fillable">False when only the signer completes it, or the template gives the app no way to fill it.</param>
/// <param name="Options">The values a drop-down or radio group accepts.</param>
/// <param name="AppValue">The app value that fills it by name; null when nothing does, so it has to be mapped.</param>
public record SigningTemplateFieldDto(string Name, string Type, string? Role, bool Fillable, bool HasDefault, List<string>? Options, string? AppValue);

/// <summary>A signing tool the app can use, and what is still missing before it can create contract documents.</summary>
public record SigningProviderDto(string Name, bool Active, bool Ready, List<string> Missing);

/// <summary><see cref="Url"/> opens the document in the signing tool's own web app.</summary>
public record SigningDocumentDto(string Id, string Name, string Status, string Url, List<string>? Warnings = null);

/// <summary>What a template defines. Token and role names here are what the app must send for them to be filled.</summary>
public record SigningTemplateDetailsDto(string Id, string Name, List<string> Roles, List<string> Tokens, List<string> Fields);

/// <summary>
/// Replaces the full set of Lodging Requests attached to a Contract. A
/// Contract has exactly one Hotel but can cover many Lodging Requests.
/// </summary>
public record SetContractLodgingRequestsDto(List<int> LodgingRequestIds);

public record ContractDocumentDto(
    int Id,
    int ContractId,
    string FileName,
    string ContentType,
    long SizeBytes,
    DateTime CreatedAtUtc,
    string CreatedBy,
    bool AdminOnly,
    string Category);

public record ContractLinkDto(
    int Id,
    int ContractId,
    string Name,
    string Url,
    DateTime CreatedAtUtc,
    string CreatedBy,
    bool AdminOnly);

public record CreateContractLinkDto(string Name, string Url, bool AdminOnly = false);

/// <summary>Switches a saved document or link between Admins only and everyone who can see the contract.</summary>
public record SetAdminOnlyDto(bool AdminOnly);

public record ContractSignedDatesDto(DateOnly HotelSignedDate, DateOnly RedCrossSignedDate);

/// <summary>A new version with the same terms, starting on <see cref="StartDate"/>.</summary>
public record DuplicateContractDto(DateOnly StartDate);
