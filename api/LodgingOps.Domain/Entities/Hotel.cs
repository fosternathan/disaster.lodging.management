using LodgingOps.Domain.Common;
using LodgingOps.Domain.Enums;

namespace LodgingOps.Domain.Entities;

/// <summary>
/// Sourcing defaults only — room-count/rate/cancellation-policy/payment terms
/// for a specific booking live on Contract, not here (the legacy app's
/// ContractHotel split, folded into Contract directly in this schema).
/// </summary>
public class Hotel : AuditableEntity
{
    /// <summary>Optimistic-concurrency token: a save fails when the row changed since the editor read it (see ConcurrencyTokens).</summary>
    public byte[] RowVersion { get; set; } = [];
    /// <summary>Deleted from the app but kept, so an admin can view and restore it. Hidden records are left out of every screen and list.</summary>
    public bool IsHidden { get; set; }
    public DateTime? HiddenAtUtc { get; set; }
    public string? HiddenBy { get; set; }

    public string Name { get; set; } = string.Empty;
    public string? AddressLine1 { get; set; }
    public string? AddressLine2 { get; set; }
    public string? City { get; set; }
    public string? StateCode { get; set; }
    public string? ZipCode { get; set; }

    public string? ContactName { get; set; }
    public string? ContactPhone { get; set; }
    public string? ContactEmail { get; set; }

    public bool ArePetsAllowed { get; set; }
    public string? Notes { get; set; }

    /// <summary>Geocoded from the address (Azure Maps) whenever the address changes. Null until first successfully geocoded.</summary>
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }

    /// <summary>The hotel's total rooms of each type; pre-fills a new Contract's room counts.</summary>
    public int DefaultSingleRoomCount { get; set; }
    public int DefaultDoubleRoomCount { get; set; }
    public int DefaultAdaRoomCount { get; set; }
    public int DefaultConferenceRoomCount { get; set; }

    public string? DefaultPaymentMethod { get; set; }
    public string? DefaultCancellationPolicy { get; set; }

    public List<Contract> Contracts { get; set; } = [];
    public List<LodgingRequest> LodgingRequests { get; set; } = [];
}
