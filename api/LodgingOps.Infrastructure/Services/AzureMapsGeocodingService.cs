using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using LodgingOps.Application.Abstractions;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Geocodes through the Azure Maps Search "Get Geocoding" API (Gen2). Authenticates with the
/// account's subscription key from configuration (AzureMaps:SubscriptionKey). Like the lookup it
/// replaces, this is best-effort: a missing key or failed call returns null rather than blocking a Hotel save.
/// </summary>
public class AzureMapsGeocodingService : IGeocodingService
{
    private readonly HttpClient _httpClient;
    private readonly string? _subscriptionKey;

    public AzureMapsGeocodingService(HttpClient httpClient, IConfiguration configuration)
    {
        _httpClient = httpClient;
        _subscriptionKey = configuration["AzureMaps:SubscriptionKey"];
    }

    public async Task<GeocodeResult?> GeocodeAsync(string addressLine1, string? city, string? stateCode, string? zipCode, CancellationToken ct)
    {
        var query = string.Join(", ", new[] { addressLine1, city, stateCode, zipCode }.Where(part => !string.IsNullOrWhiteSpace(part)));
        if (string.IsNullOrWhiteSpace(query) || string.IsNullOrWhiteSpace(_subscriptionKey)) return null;

        // The key goes in a header, not the URL: HttpClient's request logging records the full URL, which would put the key in the logs.
        var url = $"geocode?api-version=2025-01-01&top=1&query={Uri.EscapeDataString(query)}";

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Add("subscription-key", _subscriptionKey);
            using var response = await _httpClient.SendAsync(request, ct);
            response.EnsureSuccessStatusCode();
            var body = await response.Content.ReadFromJsonAsync<GeocodeResponse>(ct);
            var feature = body?.Features?.FirstOrDefault();
            // GeoJSON order is [longitude, latitude].
            if (feature?.Geometry?.Coordinates is not { Count: >= 2 } point) return null;

            return new GeocodeResult(
                ToCoordinate(point[1]),
                ToCoordinate(point[0]),
                MapAddressType(feature.Properties?.Type),
                ParseBoundingBox(feature.BoundingBox));
        }
        // Best-effort: an unreachable service, a timeout (HttpClient reports it as a cancellation) or an unreadable reply all mean
        // "no coordinates", never a failed Hotel save. A cancellation by the caller still propagates.
        catch (Exception ex) when (ex is HttpRequestException or System.Text.Json.JsonException or NotSupportedException
            || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            return null;
        }
    }

    // The Hotels radius search only distinguishes broad region matches ("state"/"country") from precise points,
    // so translate Azure Maps' entity types into the same vocabulary the web app already understands.
    internal static string? MapAddressType(string? type) => type switch
    {
        "Country" => "country",
        "AdminDivision1" => "state",
        "AdminDivision2" => "county",
        "Locality" or "Neighborhood" or "PopulatedPlace" => "city",
        "PostalCodeArea" => "postcode",
        "Address" or "RoadBlock" or "RoadIntersection" => "house",
        null => null,
        _ => type.ToLowerInvariant(),
    };

    // Azure Maps' JSON numbers are short decimals (27.95). Converting the double directly can keep its binary error
    // (27.949999999999999...), so go through the shortest round-trip text, which is the number as written.
    private static decimal ToCoordinate(double value) =>
        decimal.Parse(value.ToString("R", CultureInfo.InvariantCulture), NumberStyles.Float, CultureInfo.InvariantCulture);

    // GeoJSON bbox is [west, south, east, north].
    private static GeocodeBoundingBox? ParseBoundingBox(List<double>? box) =>
        box is { Count: 4 } ? new GeocodeBoundingBox(ToCoordinate(box[1]), ToCoordinate(box[3]), ToCoordinate(box[0]), ToCoordinate(box[2])) : null;

    private class GeocodeResponse
    {
        [JsonPropertyName("features")]
        public List<Feature>? Features { get; set; }
    }

    private class Feature
    {
        [JsonPropertyName("geometry")]
        public FeatureGeometry? Geometry { get; set; }

        [JsonPropertyName("properties")]
        public FeatureProperties? Properties { get; set; }

        [JsonPropertyName("bbox")]
        public List<double>? BoundingBox { get; set; }
    }

    private class FeatureGeometry
    {
        [JsonPropertyName("coordinates")]
        public List<double>? Coordinates { get; set; }
    }

    private class FeatureProperties
    {
        [JsonPropertyName("type")]
        public string? Type { get; set; }
    }
}
