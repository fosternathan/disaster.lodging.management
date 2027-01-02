using LodgingOps.Api.Auth;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>
/// The change history of one record, shown on its Activity tab. Clients, Hotels and Lodging Requests are open to anyone who can
/// open that record; Contracts and Disaster Responses are Admin only, like the whole audit log
/// (<see cref="AuditLogsController"/>). DR users are refused by the default-deny filter.
/// </summary>
[ApiController]
[Route("api/record-history")]
public class RecordHistoryController(IApplicationDbContext db) : ControllerBase
{
    public const int Take = 500;

    [HttpGet("{type}/{id:int}")]
    public async Task<ActionResult<List<AuditLogEntryDto>>> Get(string type, int id, CancellationToken ct)
    {
        // Hidden (deleted) records are only an Admin's business, through Deleted Items.
        var (entityName, visible) = type switch
        {
            "client" => ("Client", await db.Clients.AnyAsync(x => x.Id == id && !x.IsHidden, ct)),
            "hotel" => ("Hotel", await db.Hotels.AnyAsync(x => x.Id == id && !x.IsHidden, ct)),
            "lodging-request" => ("LodgingRequest", await db.LodgingRequests.AnyAsync(x => x.Id == id && !x.IsHidden, ct)),
            _ => (string.Empty, false),
        };
        return visible ? await HistoryOf(entityName, id, ct) : NotFound();
    }

    [HttpGet("contract/{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<AuditLogEntryDto>>> GetContract(int id, CancellationToken ct) =>
        await db.Contracts.AnyAsync(x => x.Id == id && !x.IsHidden, ct) ? await HistoryOf("Contract", id, ct) : NotFound();

    [HttpGet("disaster-response/{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<AuditLogEntryDto>>> GetDisasterResponse(int id, CancellationToken ct) =>
        await db.DisasterResponses.AnyAsync(x => x.Id == id, ct) ? await HistoryOf("DisasterResponse", id, ct) : NotFound();

    private async Task<List<AuditLogEntryDto>> HistoryOf(string entityName, int id, CancellationToken ct)
    {
        var items = await db.AuditLog.AsNoTracking()
            .Where(a => a.EntityName == entityName && a.EntityId == id)
            .OrderByDescending(a => a.ChangedAtUtc).ThenByDescending(a => a.Id)
            .Take(Take)
            .ToListAsync(ct);

        return items.Select(a => new AuditLogEntryDto(
            a.Id, a.EntityName, a.EntityId, a.FieldName, a.OldValue, a.NewValue, a.ChangeType, a.ChangedBy, a.ChangedAtUtc)).ToList();
    }
}
