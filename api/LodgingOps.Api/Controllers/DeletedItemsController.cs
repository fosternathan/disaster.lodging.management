using LodgingOps.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>
/// Deleted contracts, hotels, clients and lodging requests. Deleting an item hides it from the app; this lets an admin see what is
/// hidden and restore it. Admin only.
/// </summary>
[ApiController]
[Route("api/deleted-items")]
public class DeletedItemsController(IApplicationDbContext db, ICurrentUserService currentUser, SecurityEventLog securityLog) : ControllerBase
{
    public const string Contract = "contract";
    public const string Hotel = "hotel";
    public const string Client = "client";
    public const string LodgingRequest = "lodging-request";

    public record DeletedItemDto(string Type, int Id, string Label, DateTime? HiddenAtUtc, string? HiddenBy);

    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<DeletedItemDto>>> GetAll(CancellationToken ct)
    {
        var contracts = await db.Contracts.AsNoTracking().Where(c => c.IsHidden)
            .Select(c => new DeletedItemDto(Contract, c.Id, $"Contract {c.ContractId} v{c.Version}", c.HiddenAtUtc, c.HiddenBy)).ToListAsync(ct);
        var hotels = await db.Hotels.AsNoTracking().Where(h => h.IsHidden)
            .Select(h => new DeletedItemDto(Hotel, h.Id, h.Name, h.HiddenAtUtc, h.HiddenBy)).ToListAsync(ct);
        var clients = await db.Clients.AsNoTracking().Where(c => c.IsHidden)
            .Select(c => new DeletedItemDto(Client, c.Id, c.FirstName + " " + c.LastName, c.HiddenAtUtc, c.HiddenBy)).ToListAsync(ct);
        var requests = await db.LodgingRequests.AsNoTracking().Where(l => l.IsHidden)
            .Select(l => new DeletedItemDto(LodgingRequest, l.Id, l.RequestId, l.HiddenAtUtc, l.HiddenBy)).ToListAsync(ct);

        return contracts.Concat(hotels).Concat(clients).Concat(requests)
            .OrderByDescending(i => i.HiddenAtUtc).ToList();
    }

    /// <summary>Brings a deleted item back into the app. A contract whose number and version are now used by a visible contract cannot be restored.</summary>
    [HttpPost("{type}/{id:int}/restore")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Restore(string type, int id, CancellationToken ct)
    {
        string label;
        switch (type)
        {
            case Contract:
                {
                    var entity = await db.Contracts.FirstOrDefaultAsync(c => c.Id == id && c.IsHidden, ct);
                    if (entity is null) return NotFound();
                    var clash = await db.Contracts.AnyAsync(c => c.ContractId == entity.ContractId && c.Version == entity.Version && !c.IsHidden, ct);
                    if (clash) return Conflict($"A visible contract {entity.ContractId} version {entity.Version} already exists, so this one cannot be restored.");
                    entity.IsHidden = false;
                    label = $"Contract {entity.ContractId} v{entity.Version}";
                    break;
                }
            case Hotel:
                {
                    var entity = await db.Hotels.FirstOrDefaultAsync(h => h.Id == id && h.IsHidden, ct);
                    if (entity is null) return NotFound();
                    entity.IsHidden = false;
                    label = entity.Name;
                    break;
                }
            case Client:
                {
                    var entity = await db.Clients.FirstOrDefaultAsync(c => c.Id == id && c.IsHidden, ct);
                    if (entity is null) return NotFound();
                    entity.IsHidden = false;
                    label = entity.FirstName + " " + entity.LastName;
                    break;
                }
            case LodgingRequest:
                {
                    var entity = await db.LodgingRequests.FirstOrDefaultAsync(l => l.Id == id && l.IsHidden, ct);
                    if (entity is null) return NotFound();
                    entity.IsHidden = false;
                    label = entity.RequestId;
                    break;
                }
            default:
                return NotFound();
        }

        await db.SaveChangesAsync(ct);
        await securityLog.RecordAsync(SecurityEvents.ItemRestored, SecurityEvents.OutcomeSuccess, null, currentUser.UserName,
            $"Restored {type}: {label}", HttpContext?.Connection.RemoteIpAddress?.ToString(), ct);
        return NoContent();
    }
}
