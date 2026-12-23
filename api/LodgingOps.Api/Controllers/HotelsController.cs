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

[ApiController]
[Route("api/hotels")]
public class HotelsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IGeocodingService _geocoding;

    public HotelsController(IApplicationDbContext db, ICurrentUserService currentUser, IGeocodingService geocoding)
    {
        _db = db;
        _currentUser = currentUser;
        _geocoding = geocoding;
    }

    [HttpGet]
    [ETag]
    public async Task<ActionResult<List<HotelDto>>> GetAll(CancellationToken ct)
    {
        var items = await _db.Hotels.AsNoTracking().Where(h => !h.IsHidden).OrderBy(h => h.Name).ToListAsync(ct);
        return items.Select(h => h.ToDto()).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<HotelDto>> GetById(int id, CancellationToken ct)
    {
        var item = await _db.Hotels.AsNoTracking().FirstOrDefaultAsync(h => h.Id == id && !h.IsHidden, ct);
        return item is null ? NotFound() : item.ToDto();
    }

    /// <summary>Geocodes an arbitrary address/city/state/zip search string for the Hotels radius search — not persisted anywhere.</summary>
    [HttpGet("geocode")]
    public async Task<ActionResult<GeocodeResultDto>> Geocode([FromQuery] string query, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(query)) return BadRequest("A search query is required.");

        var result = await _geocoding.GeocodeAsync(query, null, null, null, ct);
        if (result is null) return NotFound();

        return new GeocodeResultDto(
            result.Latitude,
            result.Longitude,
            result.AddressType,
            result.BoundingBox?.South,
            result.BoundingBox?.North,
            result.BoundingBox?.West,
            result.BoundingBox?.East);
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<HotelDto>> Create(UpsertHotelDto dto, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dto.Name)) return BadRequest("Name is required.");
        var lookupError = await ValidateLookupsAsync(dto, ct);
        if (lookupError is not null) return BadRequest(lookupError);

        var entity = Apply(new Hotel(), dto);
        await GeocodeIfNeededAsync(entity, addressChanged: true, ct);
        _db.Hotels.Add(entity);
        await _db.SaveChangesAsync(ct);

        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, entity.ToDto());
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<HotelDto>> Update(int id, UpsertHotelDto dto, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dto.Name)) return BadRequest("Name is required.");
        var lookupError = await ValidateLookupsAsync(dto, ct);
        if (lookupError is not null) return BadRequest(lookupError);

        var entity = await _db.Hotels.FindAsync([id], ct);
        if (entity is null || entity.IsHidden) return NotFound();

        if (!ConcurrencyTokens.TryApply(_db, entity, dto.RowVersion)) return BadRequest("The row version is not valid.");

        var addressChanged = entity.AddressLine1 != dto.AddressLine1 || entity.City != dto.City
            || entity.StateCode != dto.StateCode || entity.ZipCode != dto.ZipCode;

        Apply(entity, dto);
        await GeocodeIfNeededAsync(entity, addressChanged, ct);
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        return entity.ToDto();
    }

    // Best-effort: a failed/unreachable geocode leaves Latitude/Longitude null
    // rather than blocking the Hotel save (see AzureMapsGeocodingService).
    private async Task GeocodeIfNeededAsync(Hotel entity, bool addressChanged, CancellationToken ct)
    {
        // Also retry when the Hotel has no coordinates yet (earlier lookup failed, or it predates geocoding),
        // so simply saving a Hotel is enough to get it onto the map and into radius searches.
        var missingCoordinates = entity.Latitude is null || entity.Longitude is null;
        if ((!addressChanged && !missingCoordinates) || string.IsNullOrWhiteSpace(entity.AddressLine1)) return;

        var result = await _geocoding.GeocodeAsync(entity.AddressLine1!, entity.City, entity.StateCode, entity.ZipCode, ct);
        // Keep any existing coordinates when only retrying and the lookup fails again.
        if (result is null && !addressChanged) return;
        entity.Latitude = result?.Latitude;
        entity.Longitude = result?.Longitude;
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var entity = await _db.Hotels.FindAsync([id], ct);
        if (entity is null || entity.IsHidden) return NotFound();


        // Deleting hides the hotel: an admin can view and restore it from Deleted Items.
        entity.IsHidden = true;
        entity.HiddenAtUtc = DateTime.UtcNow;
        entity.HiddenBy = _currentUser.UserName;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    private async Task<string?> ValidateLookupsAsync(UpsertHotelDto dto, CancellationToken ct) =>
        await LookupCodeValidation.ErrorAsync(_db, LookupCategory.PaymentMethod, "Payment Method", dto.DefaultPaymentMethod, false, ct)
        ?? await LookupCodeValidation.ErrorAsync(_db, LookupCategory.CancellationPolicy, "Cancellation Policy", dto.DefaultCancellationPolicy, false, ct);

    private static Hotel Apply(Hotel entity, UpsertHotelDto dto)
    {
        entity.Name = dto.Name;
        entity.AddressLine1 = dto.AddressLine1;
        entity.AddressLine2 = dto.AddressLine2;
        entity.City = dto.City;
        entity.StateCode = dto.StateCode;
        entity.ZipCode = dto.ZipCode;
        entity.ContactName = dto.ContactName;
        entity.ContactPhone = dto.ContactPhone;
        entity.ContactEmail = dto.ContactEmail;
        entity.ArePetsAllowed = dto.ArePetsAllowed;
        entity.Notes = dto.Notes;
        entity.DefaultSingleRoomCount = dto.DefaultSingleRoomCount;
        entity.DefaultDoubleRoomCount = dto.DefaultDoubleRoomCount;
        entity.DefaultAdaRoomCount = dto.DefaultAdaRoomCount;
        entity.DefaultConferenceRoomCount = dto.DefaultConferenceRoomCount;
        entity.DefaultPaymentMethod = dto.DefaultPaymentMethod;
        entity.DefaultCancellationPolicy = dto.DefaultCancellationPolicy;
        return entity;
    }
}
