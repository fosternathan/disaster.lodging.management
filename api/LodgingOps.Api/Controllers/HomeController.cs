using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

[ApiController]
[Route("api/home")]
public class HomeController : ControllerBase
{
    private readonly IApplicationDbContext _db;

    public HomeController(IApplicationDbContext db) => _db = db;

    /// <summary>
    /// The Home tiles (see docs/dashboard-kpis.md). A Contract is Active when today is within its dates and Inactive when it is not, as long as
    /// its Disaster Response is Open; Closed ones are Archived and counted in neither. Staff rooms are the regular plus ADA rooms on requests that
    /// have no Client, are linked to such a Contract, and belong to an Open Disaster Response.
    /// </summary>
    [HttpGet("figures")]
    [ETag]
    public async Task<ActionResult<HomeFiguresDto>> GetFigures(CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var open = DisasterResponseStatus.Open;

        var contracts = _db.Contracts.AsNoTracking().Where(c => !c.IsHidden && c.DisasterResponse!.Status == open);
        var activeContracts = contracts.Where(c => c.StartDate <= today && today <= c.EndDate);
        var inactiveContracts = contracts.Where(c => !(c.StartDate <= today && today <= c.EndDate));

        var staffRequests = _db.LodgingRequests.AsNoTracking()
            .Where(l => !l.IsHidden && l.ClientId == null && l.ContractId != null && l.DisasterResponse!.Status == open);

        async Task<int> StaffRoomsAsync(IQueryable<Domain.Entities.Contract> onContracts) =>
            await staffRequests.Where(l => onContracts.Any(c => c.Id == l.ContractId))
                .SumAsync(l => l.StaffRoomsNeeded + l.StaffAdaRoomsNeeded, ct);

        return new HomeFiguresDto(
            await _db.DisasterResponses.CountAsync(d => d.Status == open, ct),
            await activeContracts.CountAsync(ct),
            await inactiveContracts.CountAsync(ct),
            await StaffRoomsAsync(activeContracts),
            await StaffRoomsAsync(inactiveContracts),
            await _db.LodgingRequests.CountAsync(l => !l.IsHidden && l.Status == LodgingRequestStatus.New, ct),
            await _db.Clients.CountAsync(c => !c.IsHidden && c.CheckInDate != null && c.CheckOutDate == null, ct),
            await _db.Hotels.CountAsync(h => !h.IsHidden, ct));
    }
}
