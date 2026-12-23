using LodgingOps.Api.Controllers;
using Microsoft.Extensions.Configuration;

namespace LodgingOps.Tests;

public class MapsControllerTests
{
    private static MapsController Create(string? key) =>
        new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["AzureMaps:SubscriptionKey"] = key }).Build());

    [Fact]
    public void Config_returns_the_configured_azure_maps_key() =>
        Assert.Equal("abc", Create("abc").GetConfig().Value!.SubscriptionKey);

    [Fact]
    public void Config_prefers_the_separate_browser_tile_key_over_the_geocoding_key()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["AzureMaps:SubscriptionKey"] = "server-key",
            ["AzureMaps:TileKey"] = "browser-key",
        }).Build();
        Assert.Equal("browser-key", new MapsController(config).GetConfig().Value!.SubscriptionKey);
    }

    [Fact]
    public void Config_returns_null_when_no_key_is_configured() =>
        Assert.Null(Create(null).GetConfig().Value!.SubscriptionKey);
}
