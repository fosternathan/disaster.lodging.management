using LodgingOps.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>Embedded reports. Everyone can list and open them; only admins can add, edit, reorder or delete.</summary>
[ApiController]
[Route("api/reports")]
public class ReportsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;

    public ReportsController(IApplicationDbContext db, ICurrentUserService currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<ActionResult<List<ReportDto>>> GetAll(CancellationToken ct)
    {
        // Admin-only reports are filtered out here, so non-admins can neither list nor open them.
        var items = await _db.Reports.AsNoTracking().Where(r => _currentUser.IsAdmin || !r.AdminOnly).OrderBy(r => r.SortOrder).ThenBy(r => r.Id).ToListAsync(ct);
        return items.Select(ToDto).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<ReportDto>> Create(UpsertReportDto dto, CancellationToken ct)
    {
        var (name, url, builtIn, error) = Validate(dto);
        if (error is not null) return BadRequest(error);

        // New reports go to the end of the list.
        var next = await _db.Reports.AnyAsync(ct) ? await _db.Reports.MaxAsync(r => r.SortOrder, ct) + 1 : 1;
        var entity = new Report { DisplayName = name, EmbedUrl = url, BuiltInReport = builtIn, ShowPowerBiButton = dto.ShowPowerBiButton, Icon = CleanIcon(dto.Icon), AdminOnly = dto.AdminOnly, ShowOnHome = dto.ShowOnHome, ShowInNav = dto.ShowInNav, SortOrder = next };
        _db.Reports.Add(entity);
        await _db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(GetAll), ToDto(entity));
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<ReportDto>> Update(int id, UpsertReportDto dto, CancellationToken ct)
    {
        var entity = await _db.Reports.FindAsync([id], ct);
        if (entity is null) return NotFound();
        var (name, url, builtIn, error) = Validate(dto);
        if (error is not null) return BadRequest(error);

        entity.DisplayName = name;
        entity.EmbedUrl = url;
        entity.BuiltInReport = builtIn;
        entity.ShowPowerBiButton = dto.ShowPowerBiButton;
        entity.Icon = CleanIcon(dto.Icon);
        entity.AdminOnly = dto.AdminOnly;
        entity.ShowOnHome = dto.ShowOnHome;
        entity.ShowInNav = dto.ShowInNav;
        await _db.SaveChangesAsync(ct);
        return ToDto(entity);
    }

    /// <summary>Sets the display order: the ids given become 1..n in that order; any report not listed follows, in its current order.</summary>
    [HttpPut("order")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<ReportDto>>> Reorder(ReorderReportsDto dto, CancellationToken ct)
    {
        var all = await _db.Reports.OrderBy(r => r.SortOrder).ThenBy(r => r.Id).ToListAsync(ct);
        var requested = (dto.Ids ?? []).Distinct().ToList();
        if (requested.Any(id => all.All(r => r.Id != id))) return BadRequest("Unknown report in the new order.");

        var ordered = requested.Select(id => all.First(r => r.Id == id)).Concat(all.Where(r => !requested.Contains(r.Id))).ToList();
        for (var i = 0; i < ordered.Count; i++) ordered[i].SortOrder = i + 1;
        await _db.SaveChangesAsync(ct);
        return ordered.Select(ToDto).ToList();
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var entity = await _db.Reports.FindAsync([id], ct);
        if (entity is null) return NotFound();

        _db.Reports.Remove(entity);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static (string Name, string Url, string? BuiltIn, string? Error) Validate(UpsertReportDto dto)
    {
        var name = dto.DisplayName?.Trim() ?? string.Empty;
        if (name.Length == 0) return (name, string.Empty, null, "Display name is required.");

        var requested = dto.BuiltInReport?.Trim();
        var builtIn = string.IsNullOrEmpty(requested) ? null : BuiltInReports.All.FirstOrDefault(k => k.Equals(requested, StringComparison.OrdinalIgnoreCase));
        if (!string.IsNullOrEmpty(requested) && builtIn is null) return (name, string.Empty, null, "Unknown built-in report.");

        // A built-in report does not need a Power BI embed; when one is given it must still be a valid https URL.
        if (builtIn is not null && string.IsNullOrWhiteSpace(dto.EmbedUrl)) return (name, string.Empty, builtIn, null);
        var url = ReportEmbed.ExtractUrl(dto.EmbedUrl);
        if (url is null) return (name, string.Empty, builtIn, "Enter an https embed URL, or paste the iframe embed code.");
        if (url.Length > 2000) return (name, url, builtIn, "The embed URL is too long.");
        return (name, url, builtIn, null);
    }

    private static string CleanIcon(string? icon) => string.IsNullOrWhiteSpace(icon) ? "DataBar" : icon.Trim()[..Math.Min(icon.Trim().Length, 50)];

    private static ReportDto ToDto(Report r) => new(r.Id, r.DisplayName, r.EmbedUrl, r.Icon, r.AdminOnly, r.ShowOnHome, r.ShowInNav, r.SortOrder, r.BuiltInReport, r.ShowPowerBiButton);
}
