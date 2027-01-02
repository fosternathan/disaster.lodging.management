using LodgingOps.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Signing.DocuSign;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>Admin-only application settings (key/value). Every endpoint requires the Admin role.</summary>
[ApiController]
[Route("api/settings")]
public class SettingsController : ControllerBase
{
    private const string SecretMask = "********";

    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;

    private readonly ISecretProtector? _secrets;

    public SettingsController(IApplicationDbContext db, ICurrentUserService currentUser, ISecretProtector? secrets = null)
    {
        _db = db;
        _currentUser = currentUser;
        _secrets = secrets;
    }

    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<AppSettingDto>>> GetAll(CancellationToken ct)
    {
        var known = AppSettingKeys.Known.Select(k => k.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var items = await _db.AppSettings.AsNoTracking().ToListAsync(ct);
        // Retired keys left behind in the table (e.g. from earlier email options) aren't shown.
        return items.Where(s => known.Contains(s.Key)).Select(ToDto).OrderBy(s => s.Key, StringComparer.OrdinalIgnoreCase).ToList();
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<AppSettingDto>> Update(int id, UpdateAppSettingDto dto, CancellationToken ct)
    {
        var entity = await _db.AppSettings.FindAsync([id], ct);
        if (entity is null) return NotFound();

        var value = dto.Value?.Trim() ?? string.Empty;
        // The browser is shown a mask for a saved secret; if that mask is sent back unchanged, keep the real value rather than saving the mask over it.
        if (AppSettingKeys.IsSecret(entity.Key) && value == SecretMask) return ToDto(entity);

        if (entity.Key is AppSettingKeys.WelcomeMessage or AppSettingKeys.DrWelcomeMessage && value.Length > AppSettingKeys.WelcomeMessageMaxLength)
            return BadRequest($"Value is too long: a welcome message can be up to {AppSettingKeys.WelcomeMessageMaxLength:N0} characters.");

        if (entity.Key == AppSettingKeys.DocumentSigningProvider)
        {
            if (SigningProviders.Find(value) is not { } provider)
                return BadRequest($"Signing Provider must be one of: {string.Join(", ", SigningProviders.All)}.");
            value = provider;
        }
        if (entity.Key == AppSettingKeys.DocuSignEnvironment && value.Length > 0)
        {
            if (AppSettingKeys.DocuSignEnvironments.FirstOrDefault(e => e.Equals(value, StringComparison.OrdinalIgnoreCase)) is not { } environment)
                return BadRequest($"DocuSign Environment must be one of: {string.Join(", ", AppSettingKeys.DocuSignEnvironments)}.");
            value = environment;
        }
        if (entity.Key == AppSettingKeys.DocuSignPrivateKey && value.Length > 0 && !DocuSignOptions.IsPrivateKey(value))
            return BadRequest("DocuSign Private Key must be the whole RSA private key, including the BEGIN and END lines.");

        // Secrets are encrypted before they are stored; everything else is saved as typed.
        entity.Value = AppSettingKeys.IsSecret(entity.Key) && _secrets is not null ? _secrets.Protect(value) : value;
        await _db.SaveChangesAsync(ct);
        return ToDto(entity);
    }

    /// <summary>Secret values are never sent to the browser: a saved secret shows as a mask, an unset one as empty.</summary>
    private static AppSettingDto ToDto(AppSetting s)
    {
        var secret = AppSettingKeys.IsSecret(s.Key);
        var value = secret && s.Value.Length > 0 ? SecretMask : s.Value;
        return new(s.Id, s.Key, value, s.Description, s.ModifiedAtUtc, s.ModifiedBy, secret, AppSettingKeys.DisplayNameFor(s.Key));
    }
}
