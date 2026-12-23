using LodgingOps.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Validation;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;

namespace LodgingOps.Api.Controllers;

[ApiController]
[Route("api/disaster-responses")]
public class DisasterResponsesController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly ILogger<DisasterResponsesController> _logger;

    // The logger is optional so unit tests can construct the controller without one; DI always supplies it.
    public DisasterResponsesController(IApplicationDbContext db, ICurrentUserService currentUser, ILogger<DisasterResponsesController>? logger = null)
    {
        _db = db;
        _currentUser = currentUser;
        _logger = logger ?? NullLogger<DisasterResponsesController>.Instance;
    }

    [HttpGet]
    [ETag]
    public async Task<ActionResult<List<DisasterResponseDto>>> GetAll(CancellationToken ct)
    {
        var items = await _db.DisasterResponses.Include(d => d.FeatureFlags).Include(d => d.Users).AsNoTracking().ToListAsync(ct);
        return items.Select(d => d.ToDto()).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<DisasterResponseDto>> GetById(int id, CancellationToken ct)
    {
        var item = await _db.DisasterResponses.Include(d => d.FeatureFlags).Include(d => d.Users).AsNoTracking().FirstOrDefaultAsync(d => d.Id == id, ct);
        return item is null ? NotFound() : item.ToDto();
    }

    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<DisasterResponseDto>> Create(UpsertDisasterResponseDto dto, CancellationToken ct)
    {
        // Disaster Responses are Admin-only in the legacy app (nav gated by IsUserAdmin).

        var validationError = Validate(dto);
        if (validationError is not null) return BadRequest(validationError);
        if (await IsDuplicateAsync(dto, excludeId: null, ct)) return Conflict(DuplicateMessage(dto));

        var entity = new DisasterResponse
        {
            Name = dto.Name,
            DrNumber = dto.DrNumber,
            FiscalYear = dto.FiscalYear,
            Status = dto.Status,
            AllowStaffRequests = dto.AllowStaffRequests,
            AllowClientRequests = dto.AllowClientRequests,
        };

        _db.DisasterResponses.Add(entity);
        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Disaster Response {DisasterResponseId} ({DroNumber}) created by {User}.", entity.Id, entity.DroNumber, _currentUser.UserName);

        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, entity.ToDto());
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<DisasterResponseDto>> Update(int id, UpsertDisasterResponseDto dto, CancellationToken ct)
    {
        var validationError = Validate(dto);
        if (validationError is not null) return BadRequest(validationError);

        var entity = await _db.DisasterResponses.Include(d => d.FeatureFlags).Include(d => d.Users).FirstOrDefaultAsync(d => d.Id == id, ct);
        if (entity is null) return NotFound();
        if (await IsDuplicateAsync(dto, excludeId: id, ct)) return Conflict(DuplicateMessage(dto));

        if (!ConcurrencyTokens.TryApply(_db, entity, dto.RowVersion)) return BadRequest("The row version is not valid.");

        entity.Name = dto.Name;
        entity.DrNumber = dto.DrNumber;
        entity.FiscalYear = dto.FiscalYear;
        entity.Status = dto.Status;
        entity.AllowStaffRequests = dto.AllowStaffRequests;
        entity.AllowClientRequests = dto.AllowClientRequests;

        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        _logger.LogInformation("Disaster Response {DisasterResponseId} ({DroNumber}) updated by {User}.", id, entity.DroNumber, _currentUser.UserName);
        return entity.ToDto();
    }

    /// <summary>The DR-only users assigned to this Disaster Response.</summary>
    [HttpGet("{id:int}/users")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<DisasterResponseUsersDto>> GetUsers(int id, CancellationToken ct)
    {
        if (!await _db.DisasterResponses.AnyAsync(d => d.Id == id, ct)) return NotFound();
        var emails = await _db.DisasterResponseUsers.AsNoTracking().Where(u => u.DisasterResponseId == id)
            .OrderBy(u => u.UserEmail).Select(u => u.UserEmail).ToListAsync(ct);
        return new DisasterResponseUsersDto(emails);
    }

    /// <summary>Replaces the DR-only users assigned to this Disaster Response.</summary>
    [HttpPut("{id:int}/users")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<DisasterResponseUsersDto>> SetUsers(int id, SetDisasterResponseUsersDto dto, CancellationToken ct)
    {
        var entity = await _db.DisasterResponses.Include(d => d.Users).FirstOrDefaultAsync(d => d.Id == id, ct);
        if (entity is null) return NotFound();

        var wanted = (dto.Emails ?? []).Select(e => e?.Trim().ToLowerInvariant() ?? string.Empty)
            .Where(e => e.Length > 0).Distinct().ToList();
        if (wanted.Any(e => e.Length > 256 || !e.Contains('@'))) return BadRequest("Each user must be a valid email address.");

        _db.DisasterResponseUsers.RemoveRange(entity.Users.Where(u => !wanted.Contains(u.UserEmail)));
        foreach (var email in wanted.Where(e => entity.Users.All(u => u.UserEmail != e)))
            entity.Users.Add(new DisasterResponseUser { UserEmail = email });

        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Disaster Response {DisasterResponseId} users set to {Count} by {User}.", id, wanted.Count, _currentUser.UserName);
        return new DisasterResponseUsersDto(wanted.OrderBy(e => e).ToList());
    }

    [HttpPut("{id:int}/feature-flags")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<DisasterResponseDto>> SetFeatureFlag(int id, SetFeatureFlagDto dto, CancellationToken ct)
    {
        // Only administrators can change which automated processes are enabled for a DR (RFP Section 7).

        var entity = await _db.DisasterResponses.Include(d => d.FeatureFlags).Include(d => d.Users).FirstOrDefaultAsync(d => d.Id == id, ct);
        if (entity is null) return NotFound();

        var flag = entity.FeatureFlags.FirstOrDefault(f => f.FeatureKey == dto.FeatureKey);
        if (flag is null)
        {
            entity.FeatureFlags.Add(new DisasterResponseFeatureFlag { DisasterResponseId = id, FeatureKey = dto.FeatureKey, IsEnabled = dto.IsEnabled });
        }
        else
        {
            flag.IsEnabled = dto.IsEnabled;
        }

        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Feature {FeatureKey} set to {IsEnabled} on Disaster Response {DisasterResponseId} by {User}.",
            dto.FeatureKey, dto.IsEnabled, id, _currentUser.UserName);
        return entity.ToDto();
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var entity = await _db.DisasterResponses.FindAsync([id], ct);
        if (entity is null) return NotFound();

        var hasDependents = await _db.Clients.AnyAsync(c => c.DisasterResponseId == id, ct)
            || await _db.LodgingRequests.AnyAsync(l => l.DisasterResponseId == id, ct)
            || await _db.Contracts.AnyAsync(c => c.DisasterResponseId == id, ct);
        if (hasDependents)
        {
            _logger.LogWarning("Delete of Disaster Response {DisasterResponseId} refused: related records attached.", id);
            return Conflict("Cannot delete a Disaster Response with Clients, Lodging Requests, or Contracts attached.");
        }

        _db.DisasterResponses.Remove(entity);
        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Disaster Response {DisasterResponseId} ({DroNumber}) deleted by {User}.", id, entity.DroNumber, _currentUser.UserName);
        return NoContent();
    }

    private Task<bool> IsDuplicateAsync(UpsertDisasterResponseDto dto, int? excludeId, CancellationToken ct) =>
        _db.DisasterResponses.AnyAsync(
            d => d.DrNumber == dto.DrNumber && d.FiscalYear == dto.FiscalYear && (excludeId == null || d.Id != excludeId),
            ct);

    private static string DuplicateMessage(UpsertDisasterResponseDto dto) =>
        $"A Disaster Response with DR Number {dto.DrNumber} and Fiscal Year {dto.FiscalYear} already exists.";

    private static readonly UpsertDisasterResponseValidator Validator = new();

    private static string? Validate(UpsertDisasterResponseDto dto) =>
        Validator.Validate(dto) is { IsValid: false } result ? result.Errors[0].ErrorMessage : null;
}
