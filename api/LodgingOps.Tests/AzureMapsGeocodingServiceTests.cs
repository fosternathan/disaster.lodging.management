using System.Net;
using System.Text;
using LodgingOps.Infrastructure.Services;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Tests;

public class AzureMapsGeocodingServiceTests
{
    private sealed class StubHandler(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public Uri? LastUri { get; private set; }
        public string? LastKeyHeader { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            LastUri = request.RequestUri;
            LastKeyHeader = request.Headers.TryGetValues("subscription-key", out var values) ? values.Single() : null;
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
        }
    }

    private static AzureMapsGeocodingService Create(StubHandler handler, string? key = "test-key") =>
        new(new HttpClient(handler) { BaseAddress = new Uri("https://atlas.microsoft.com/") },
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["AzureMaps:SubscriptionKey"] = key }).Build());

    [Fact]
    public async Task Maps_point_bounding_box_and_type_from_geojson()
    {
        var handler = new StubHandler(HttpStatusCode.OK,
            """{"features":[{"geometry":{"coordinates":[-82.46,27.95]},"bbox":[-82.5,27.9,-82.4,28.0],"properties":{"type":"AdminDivision1"}}]}""");

        var result = await Create(handler).GeocodeAsync("Florida", null, null, null, default);

        Assert.NotNull(result);
        Assert.Equal(27.95m, result.Latitude);
        Assert.Equal(-82.46m, result.Longitude);
        Assert.Equal("state", result.AddressType);
        Assert.Equal(new LodgingOps.Application.Abstractions.GeocodeBoundingBox(27.9m, 28.0m, -82.5m, -82.4m), result.BoundingBox);
        Assert.Equal("test-key", handler.LastKeyHeader);
        Assert.DoesNotContain("test-key", handler.LastUri!.ToString()); // the key must never be in the URL (it would be logged)
    }

    [Fact]
    public async Task Returns_null_without_a_subscription_key()
    {
        Assert.Null(await Create(new StubHandler(HttpStatusCode.OK, "{}"), key: null).GeocodeAsync("1 Main St", null, null, null, default));
    }

    [Fact]
    public async Task Returns_null_when_there_are_no_matches_or_the_call_fails()
    {
        Assert.Null(await Create(new StubHandler(HttpStatusCode.OK, """{"features":[]}""")).GeocodeAsync("nowhere", null, null, null, default));
        Assert.Null(await Create(new StubHandler(HttpStatusCode.Forbidden, "{}")).GeocodeAsync("1 Main St", null, null, null, default));
    }

    private sealed class ThrowingHandler(Exception error) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) => throw error;
    }

    [Fact]
    public async Task Returns_null_for_an_unreadable_reply_or_a_timeout_but_not_when_the_caller_cancels()
    {
        Assert.Null(await Create(new StubHandler(HttpStatusCode.OK, "not json")).GeocodeAsync("1 Main St", null, null, null, default));

        var timeout = new TaskCanceledException("timed out"); // what HttpClient throws when its own timeout elapses
        Assert.Null(await new AzureMapsGeocodingService(new HttpClient(new ThrowingHandler(timeout)) { BaseAddress = new Uri("https://atlas.microsoft.com/") },
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["AzureMaps:SubscriptionKey"] = "k" }).Build())
            .GeocodeAsync("1 Main St", null, null, null, default));

        using var cts = new CancellationTokenSource();
        cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => new AzureMapsGeocodingService(
            new HttpClient(new ThrowingHandler(new TaskCanceledException())) { BaseAddress = new Uri("https://atlas.microsoft.com/") },
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["AzureMaps:SubscriptionKey"] = "k" }).Build())
            .GeocodeAsync("1 Main St", null, null, null, cts.Token));
    }
}
