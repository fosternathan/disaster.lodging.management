using LodgingOps.Domain.Entities;

namespace LodgingOps.Api.Services;

/// <summary>
/// The file a Disaster Response is archived to: its own rows as they are stored, plus the hotels and tax types they point
/// at. Ids are only meaningful inside the file; an import gives every row a new one.
/// </summary>
public sealed class DisasterArchive
{
    public const int CurrentVersion = 1;

    public int FormatVersion { get; set; } = CurrentVersion;
    public DateTime ArchivedAtUtc { get; set; }
    public string ArchivedBy { get; set; } = string.Empty;
    public DisasterResponse DisasterResponse { get; set; } = new();
    public List<DisasterResponseFeatureFlag> FeatureFlags { get; set; } = [];
    public List<DisasterResponseUser> Users { get; set; } = [];
    public List<Hotel> Hotels { get; set; } = [];
    public List<LookupValue> TaxTypes { get; set; } = [];
    public List<Client> Clients { get; set; } = [];
    public List<LodgingRequest> LodgingRequests { get; set; } = [];
    public List<LodgingRequestIntake> Intakes { get; set; } = [];
    public List<Contract> Contracts { get; set; } = [];
    public List<ContractTax> ContractTaxes { get; set; } = [];
    public List<ContractLodgingRequest> ContractLodgingRequests { get; set; } = [];
    public List<ContractAmendment> Amendments { get; set; } = [];
    public List<ContractLink> Links { get; set; } = [];
    public List<ContractDocument> Documents { get; set; } = [];
}

public sealed record DisasterArchiveCounts(int Clients, int LodgingRequests, int Contracts, int Hotels, int Links, int Documents);

/// <summary>What an import did. <paramref name="SkippedDocuments"/> had no stored file in this environment.</summary>
public sealed record DisasterImportResultDto(int DisasterResponseId, string DroNumber, DisasterArchiveCounts Imported, int HotelsCreated, int SkippedDocuments);
