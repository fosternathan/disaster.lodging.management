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

namespace LodgingOps.Api.Controllers;

[ApiController]
[Route("api/clients")]
public class ClientsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;

    public ClientsController(IApplicationDbContext db, ICurrentUserService currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    [HttpGet]
    [ETag]
    public async Task<ActionResult<List<ClientDto>>> GetAll([FromQuery] int? disasterResponseId, CancellationToken ct)
    {
        var query = _db.Clients.Where(c => !c.IsHidden).Include(c => c.DisasterResponse).Include(c => c.LodgingRequests).AsNoTracking();
        if (disasterResponseId is int droId) query = query.Where(c => c.DisasterResponseId == droId);

        var items = await query.OrderBy(c => c.LastName).ToListAsync(ct);
        return items.Select(c => c.ToDto()).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<ClientDto>> GetById(int id, CancellationToken ct)
    {
        var item = await _db.Clients.Include(c => c.DisasterResponse).Include(c => c.LodgingRequests).AsNoTracking().FirstOrDefaultAsync(c => c.Id == id && !c.IsHidden, ct);
        return item is null ? NotFound() : item.ToDto();
    }

    /// <summary>The Client's room number history — the audit log restricted to that one field, newest first.</summary>
    [HttpGet("{id:int}/room-history")]
    public async Task<ActionResult<List<RoomNumberHistoryDto>>> GetRoomHistory(int id, CancellationToken ct)
    {
        if (!await _db.Clients.AnyAsync(c => c.Id == id, ct)) return NotFound();

        var entries = await _db.AuditLog.AsNoTracking()
            .Where(a => a.EntityName == nameof(Client) && a.EntityId == id && a.FieldName == nameof(Client.RoomNumber))
            .OrderByDescending(a => a.ChangedAtUtc).ThenByDescending(a => a.Id)
            .ToListAsync(ct);
        return entries
            .Select(a => new RoomNumberHistoryDto(a.Id, a.OldValue, a.NewValue, a.ChangeType, a.ChangedBy, a.ChangedAtUtc))
            .ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ClientDto>> Create(UpsertClientDto dto, CancellationToken ct)
    {
        // A brand-new Client can't have an assigned room yet — mirrors legacy's
        // check-in-requires-an-assigned-room rule (ValidateClient).
        var validationError = Validate(dto, hasAssignedRooms: false);
        if (validationError is not null) return BadRequest(validationError);

        var entity = Apply(new Client(), dto);
        entity.Status = DetermineStatus(entity, hasAssignedRooms: false);
        _db.Clients.Add(entity);
        await _db.SaveChangesAsync(ct);

        entity.DisasterResponse = await _db.DisasterResponses.FindAsync([dto.DisasterResponseId], ct);
        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, entity.ToDto());
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ClientDto>> Update(int id, UpsertClientDto dto, CancellationToken ct)
    {
        var hasAssignedRooms = await _db.LodgingRequests.AnyAsync(
            l => l.ClientId == id && (l.NumberSingleRoomsAssigned > 0 || l.NumberDoubleRoomsAssigned > 0 || l.NumberAdaRoomsAssigned > 0 || l.NumberConferenceRoomsAssigned > 0), ct);

        var validationError = Validate(dto, hasAssignedRooms);
        if (validationError is not null) return BadRequest(validationError);

        var entity = await _db.Clients.Include(c => c.DisasterResponse).Include(c => c.LodgingRequests).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (entity is null) return NotFound();

        if (!ConcurrencyTokens.TryApply(_db, entity, dto.RowVersion)) return BadRequest("The row version is not valid.");

        Apply(entity, dto);
        entity.Status = DetermineStatus(entity, hasAssignedRooms);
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

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var entity = await _db.Clients.FindAsync([id], ct);
        if (entity is null || entity.IsHidden) return NotFound();


        // Deleting hides the client: an admin can view and restore it from Deleted Items.
        entity.IsHidden = true;
        entity.HiddenAtUtc = DateTime.UtcNow;
        entity.HiddenBy = _currentUser.UserName;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static string? Validate(UpsertClientDto dto, bool hasAssignedRooms) =>
        new UpsertClientValidator(hasAssignedRooms).Validate(dto) is { IsValid: false } result ? result.Errors[0].ErrorMessage : null;

    /// <summary>
    /// Mirrors the legacy app's DetermineClientStatus precedence: Lockout →
    /// Checked-Out → Checked-In → Assigned (has a room assigned but hasn't
    /// checked in yet) → fallback to the stored status.
    /// </summary>
    private static Domain.Enums.ClientStatus DetermineStatus(Client client, bool hasAssignedRooms)
    {
        if (client.LockoutDate is not null) return Domain.Enums.ClientStatus.LockedOut;
        if (client.CheckOutDate is not null) return Domain.Enums.ClientStatus.CheckedOut;
        if (client.CheckInDate is not null) return Domain.Enums.ClientStatus.CheckedIn;
        if (hasAssignedRooms) return Domain.Enums.ClientStatus.Assigned;
        return client.Status;
    }

    private static Client Apply(Client entity, UpsertClientDto dto)
    {
        entity.DisasterResponseId = dto.DisasterResponseId;
        entity.FirstName = dto.FirstName;
        entity.LastName = dto.LastName;
        entity.Notes = dto.Notes;
        entity.CheckInDate = dto.CheckInDate;
        entity.CheckOutDate = dto.CheckOutDate;
        entity.LockoutDate = dto.LockoutDate;
        entity.LockoutReason = dto.LockoutReason;
        entity.RoomNumber = dto.RoomNumber;
        entity.NumberOfPeople = dto.NumberOfPeople;
        entity.NumberOfVehicles = dto.NumberOfVehicles;
        entity.NumberOfPets = dto.NumberOfPets;
        entity.PetTypes = dto.PetTypes;
        entity.OtherPetType = dto.OtherPetType;
        entity.CurrentLocation = dto.CurrentLocation;
        entity.RcCareCaseNumber = dto.RcCareCaseNumber;
        entity.NeedsAdaRoom = dto.NeedsAdaRoom;
        entity.LengthOfStayDays = dto.LengthOfStayDays;
        entity.NumberOfRooms = dto.NumberOfRooms;
        return entity;
    }
}
