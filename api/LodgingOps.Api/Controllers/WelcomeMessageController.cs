using LodgingOps.Api.Auth;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>The welcome message for the caller's role. Admins edit both messages on the Settings page.</summary>
[ApiController]
[AllowDrUser]
[Route("api/welcome-message")]
public class WelcomeMessageController(IApplicationDbContext db, ICurrentUserService currentUser) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<WelcomeMessageDto>> Get(CancellationToken ct)
    {
        var key = currentUser.Role == AppRole.DrUser ? AppSettingKeys.DrWelcomeMessage : AppSettingKeys.WelcomeMessage;
        var value = await db.AppSettings.AsNoTracking().Where(s => s.Key == key).Select(s => s.Value).FirstOrDefaultAsync(ct);
        return new WelcomeMessageDto(value ?? string.Empty);
    }
}
