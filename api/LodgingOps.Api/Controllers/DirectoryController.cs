using LodgingOps.Api.Auth;
using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>The people a lodging request can name as its Requestor, read from the Entra ID tenant.</summary>
[ApiController]
[Route("api/directory")]
public class DirectoryController(IApplicationDbContext db, IDirectoryService directory, ICurrentUserService currentUser, ILogger<DirectoryController> logger) : ControllerBase
{
    public static string[] SplitGroupIds(string? value) =>
        (value ?? string.Empty).Split([';', ',', '\n', ' '], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    /// <summary>Tenant users, narrowed to the Requestor Groups setting when it is filled in. Only for people who can edit requests and signed in through Entra ID:
    /// an email sign-in may belong to someone outside the tenant, who must not be able to list its people.</summary>
    [HttpGet("requestors")]
    public async Task<ActionResult<IReadOnlyList<DirectoryUser>>> Requestors(CancellationToken ct = default)
    {
        if (!currentUser.CanEdit || User.Identity?.AuthenticationType == SessionAuthenticationHandler.SchemeName)
            return StatusCode(StatusCodes.Status403Forbidden);

        var setting = await db.AppSettings.AsNoTracking().Where(s => s.Key == AppSettingKeys.RequestorGroups).Select(s => s.Value).FirstOrDefaultAsync(ct);
        try
        {
            return Ok(await directory.GetUsersAsync(SplitGroupIds(setting), ct));
        }
        catch (Exception ex) when (ex is HttpRequestException or Azure.Identity.CredentialUnavailableException or Azure.Identity.AuthenticationFailedException)
        {
            logger.LogError(ex, "Could not read the Requestor list from Microsoft Graph.");
            return Problem("The list of people could not be loaded from Entra ID.", statusCode: StatusCodes.Status502BadGateway);
        }
    }
}
