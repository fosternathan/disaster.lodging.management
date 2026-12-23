namespace LodgingOps.Application.Abstractions;

public record GeocodeBoundingBox(decimal South, decimal North, decimal West, decimal East);

// AddressType is the geocoder's address type (mapped from Azure Maps' entity type) (e.g. "house", "city", "state", "country") — used to tell a
// broad region match (state/country) from a precise point so the Hotels radius search can switch from
// point+radius filtering to bounding-box containment for those broad matches.
public record GeocodeResult(decimal Latitude, decimal Longitude, string? AddressType = null, GeocodeBoundingBox? BoundingBox = null);

/// <summary>
/// Turns a free-text address into coordinates. Backed by Azure Maps
/// Search geocoding (needs AzureMaps:SubscriptionKey).
/// </summary>
public interface IGeocodingService
{
    Task<GeocodeResult?> GeocodeAsync(string addressLine1, string? city, string? stateCode, string? zipCode, CancellationToken ct);
}
