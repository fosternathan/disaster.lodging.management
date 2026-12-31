using System.Globalization;
using LodgingOps.Api.Auth;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>Read-only lookups for another application's server, which signs in with a shared key (see <see cref="IntegrationKeyAuthenticationHandler"/>).</summary>
[ApiController]
[Route("api/integrations")]
[Authorize(Policy = Policies.Integration)]
public class IntegrationsController(IApplicationDbContext db) : ControllerBase
{
    /// <summary>Answers 204 when the caller's key is accepted, for a "test connection" button.</summary>
    [HttpGet("status")]
    public IActionResult Status() => NoContent();

    /// <summary>
    /// The hotels in use on one DR, given as "466-22": those with a contract that is not voided, or a lodging request that is not cancelled.
    /// </summary>
    [HttpGet("hotels")]
    public async Task<ActionResult<IntegrationHotelsDto>> Hotels([FromQuery] string? drNumber, CancellationToken ct)
    {
        if (!TryParseDrNumber(drNumber, out var number, out var year)) return BadRequest("Give the DR number as 466-22.");
        var name = $"{number}-{year:D2}";
        var drs = await db.DisasterResponses.AsNoTracking().Where(d => d.DrNumber == number && d.FiscalYear % 100 == year).Select(d => d.Id).ToListAsync(ct);
        if (drs.Count == 0) return new IntegrationHotelsDto(name, false, []);

        var hotels = await db.Hotels.AsNoTracking()
            .Where(h => !h.IsHidden
                && (db.Contracts.Any(c => c.HotelId == h.Id && drs.Contains(c.DisasterResponseId) && !c.IsHidden && c.Status != ContractStatus.Voided)
                    || db.LodgingRequests.Any(r => r.HotelId == h.Id && drs.Contains(r.DisasterResponseId) && !r.IsHidden && r.Status != LodgingRequestStatus.Cancelled)))
            .OrderBy(h => h.Name).ThenBy(h => h.Id)
            .Select(h => new IntegrationHotelDto(h.Id, h.Name, h.AddressLine1, h.City, h.StateCode, h.ZipCode, h.ContactPhone))
            .ToListAsync(ct);
        return new IntegrationHotelsDto(name, true, hotels);
    }

    /// <summary>Reads "466-22" into its number and two-digit fiscal year.</summary>
    public static bool TryParseDrNumber(string? text, out int number, out int year)
    {
        (number, year) = (0, 0);
        var parts = (text ?? string.Empty).Trim().Split('-');
        return parts.Length == 2 && parts[1].Length == 2
            && int.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out number)
            && int.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out year);
    }
}
