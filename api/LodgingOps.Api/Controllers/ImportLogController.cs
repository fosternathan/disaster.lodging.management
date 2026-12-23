using LodgingOps.Api.Auth;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>
/// The emails read from the import mailbox and what was done with each. Admins see every entry; a DR user sees only the
/// entries for the Disaster Responses they are assigned to. Everyone else is denied.
/// </summary>
[ApiController]
[Route("api/import-log")]
public class ImportLogController : ControllerBase
{
    public const int DefaultTake = 1000;
    public const int MaxTake = 5000;

    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;

    public ImportLogController(IApplicationDbContext db, ICurrentUserService currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    /// <summary>Newest first. <paramref name="take"/> is clamped to 1..<see cref="MaxTake"/>.</summary>
    [HttpGet]
    [AllowDrUser]
    public async Task<ActionResult<List<ImportLogEntryDto>>> Get(
        [FromQuery] int take = DefaultTake, [FromQuery] ImportOutcome? outcome = null, [FromQuery] int? disasterResponseId = null, CancellationToken ct = default)
    {
        var isDrUser = _currentUser.Role == AppRole.DrUser;
        // Every signed-in role can read the import log: admins and staff see every entry, DR users only their own Disaster Responses.

        var query = _db.ImportLog.AsNoTracking().AsQueryable();

        if (isDrUser && !_currentUser.ActualAdmin)
        {
            // Emails that could not be tied to a Disaster Response (unknown DR, unrelated subject) are admin-only.
            var email = _currentUser.UserName.Trim().ToLowerInvariant();
            var assigned = _db.DisasterResponseUsers.AsNoTracking().Where(u => u.UserEmail == email).Select(u => u.DisasterResponseId);
            query = query.Where(l => l.DisasterResponseId != null && assigned.Contains(l.DisasterResponseId.Value));
        }

        if (disasterResponseId is int dr) query = query.Where(l => l.DisasterResponseId == dr);
        if (outcome is not null) query = query.Where(l => l.Outcome == outcome);

        var items = await query
            .OrderByDescending(l => l.ProcessedAtUtc).ThenByDescending(l => l.Id)
            .Take(Math.Clamp(take, 1, MaxTake))
            .ToListAsync(ct);

        var drIds = items.Where(l => l.DisasterResponseId != null).Select(l => l.DisasterResponseId!.Value).Distinct().ToList();
        var drs = (await _db.DisasterResponses.AsNoTracking().Where(d => drIds.Contains(d.Id)).ToListAsync(ct))
            .ToDictionary(d => d.Id, d => $"{d.DroNumber} {d.Name}");

        return items.Select(l => new ImportLogEntryDto(
            l.Id, l.ProcessedAtUtc, l.ReceivedAtUtc, l.Subject, l.FromAddress, l.Outcome, l.Message, l.DisasterResponseId,
            l.DisasterResponseId is int id && drs.TryGetValue(id, out var label) ? label : null, l.RequestId)).ToList();
    }
}
