using Microsoft.AspNetCore.Mvc;

namespace LodgingOps.Api.Controllers;

public record MapsConfigDto(string? SubscriptionKey);

/// <summary>
/// Hands the signed-in web app the Azure Maps key it needs to load map tiles in the browser
/// so it doesn't have to be baked into the web build. The browser gets AzureMaps:TileKey (a key separate from the one the API
/// uses for geocoding, the account's secondary key in Azure) so a key exposed to browsers can be rotated on its own; it falls
/// back to AzureMaps:SubscriptionKey when no separate tile key is configured (local development).
/// </summary>
[ApiController]
[Route("api/maps")]
public class MapsController : ControllerBase
{
    private readonly IConfiguration _configuration;

    public MapsController(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    [HttpGet("config")]
    public ActionResult<MapsConfigDto> GetConfig() => new MapsConfigDto(
        _configuration["AzureMaps:TileKey"] is { Length: > 0 } tileKey ? tileKey : _configuration["AzureMaps:SubscriptionKey"]);
}
