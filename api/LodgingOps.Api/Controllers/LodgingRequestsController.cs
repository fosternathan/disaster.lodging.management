using LodgingOps.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

[ApiController]
[Route("api/lodging-requests")]
public class LodgingRequestsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly ILodgingRequestService _lodgingRequestService;

    public LodgingRequestsController(IApplicationDbContext db, ICurrentUserService currentUser, ILodgingRequestService lodgingRequestService)
    {
        _db = db;
        _currentUser = currentUser;
        _lodgingRequestService = lodgingRequestService;
    }

    [HttpGet]
    [ETag]
    public async Task<ActionResult<List<LodgingRequestDto>>> GetAll([FromQuery] int? disasterResponseId, [FromQuery] string? status, CancellationToken ct)
    {
        var query = _db.LodgingRequests.Where(l => !l.IsHidden).Include(l => l.Client).Include(l => l.Hotel).Include(l => l.DisasterResponse).AsNoTracking();
        if (disasterResponseId is int droId) query = query.Where(l => l.DisasterResponseId == droId);
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(l => l.Status == status);

        var items = await query.OrderByDescending(l => l.RequestDate).ToListAsync(ct);
        return items.Select(l => l.ToDto()).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<LodgingRequestDto>> GetById(int id, CancellationToken ct)
    {
        var item = await _db.LodgingRequests.Include(l => l.Client).Include(l => l.Hotel).Include(l => l.DisasterResponse).AsNoTracking().FirstOrDefaultAsync(l => l.Id == id && !l.IsHidden, ct);
        return item is null ? NotFound() : item.ToDto();
    }

    /// <summary>Previews the generated Request Id for a new request: client request when clientId is given, otherwise staff.</summary>
    [HttpGet("next-request-id")]
    public async Task<ActionResult<RequestIdPreviewDto>> PreviewRequestId([FromQuery] int disasterResponseId, [FromQuery] int? clientId, CancellationToken ct, [FromQuery] string? vcnNumber = null)
    {
        var requestId = await _lodgingRequestService.PreviewRequestIdAsync(disasterResponseId, clientId, ct, vcnNumber);
        return requestId is null ? NotFound() : new RequestIdPreviewDto(requestId);
    }

    /// <summary>UC-1: create a New Client or Staff request. RequestId is generated server-side.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<LodgingRequestDto>> Create(CreateLodgingRequestDto dto, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dto.RequestorEmail))
            return BadRequest("Requestor Email is required.");
        if (dto.RequestorName?.Trim().Length > 255)
            return BadRequest("Requestor cannot exceed 255 characters.");
        if (dto.ClientId is null && dto.StaffRoomsNeeded <= 0 && dto.StaffAdaRoomsNeeded <= 0)
            return BadRequest("A Staff request needs at least one regular or ADA room.");
        if (dto.StaffConferenceRoomsNeeded < 0)
            return BadRequest("Conference rooms needed cannot be negative.");
        if ((dto.ActionType ?? LodgingRequestActionType.New) == LodgingRequestActionType.New && dto.NumberOfRooms is <= 0)
            return BadRequest("Number of rooms must be greater than 0 for a New lodging request.");

        try
        {
            var created = await _lodgingRequestService.CreateAsync(dto, ct);
            return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ex.Message);
        }
    }

    /// <summary>UC-9 (Cancellation) / UC-10 (Extension).</summary>
    /// <summary>The unsaved request a Cancel / Extend would create, for the user to edit first.</summary>
    [HttpPost("cancellation-or-extension/preview")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<LodgingRequestDto>> PreviewCancellationOrExtension(CreateCancellationOrExtensionDto dto, CancellationToken ct)
    {
        try
        {
            var (draft, _) = await _lodgingRequestService.CreateCancellationOrExtensionAsync(dto, ct, preview: true);
            return draft;
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ex.Message);
        }
    }

    [HttpPost("cancellation-or-extension")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<IActionResult> CreateCancellationOrExtension(CreateCancellationOrExtensionDto dto, CancellationToken ct)
    {
        try
        {
            var (newRequest, amendment) = await _lodgingRequestService.CreateCancellationOrExtensionAsync(dto, ct);
            return Ok(new { newRequest, amendment });
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ex.Message);
        }
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<LodgingRequestDto>> Update(int id, UpdateLodgingRequestDto dto, CancellationToken ct)
    {
        var entity = await _db.LodgingRequests.Include(l => l.Client).Include(l => l.Hotel).Include(l => l.DisasterResponse).FirstOrDefaultAsync(l => l.Id == id, ct);
        if (entity is null) return NotFound();
        if (!ConcurrencyTokens.TryApply(_db, entity, dto.RowVersion)) return BadRequest("The row version is not valid.");

        if (string.IsNullOrWhiteSpace(dto.RequestorEmail))
            return BadRequest("Requestor Email is required.");
        if (dto.RequestorName?.Trim().Length > 255)
            return BadRequest("Requestor cannot exceed 255 characters.");

        // The Request Id is always editable; an unchanged or blank value leaves it alone.
        var newRequestId = dto.RequestId?.Trim();
        if (!string.IsNullOrEmpty(newRequestId) && newRequestId != entity.RequestId)
        {
            if (newRequestId.Length > 50)
                return BadRequest("Request ID cannot exceed 50 characters.");
            if (await _db.LodgingRequests.AnyAsync(l => l.RequestId == newRequestId && l.Id != id, ct))
                return BadRequest("That Request ID is already in use. Edit it to a unique value.");
            entity.RequestId = newRequestId;
        }

        if ((dto.IsStaff ?? entity.ClientId is null)
            && RequestAmendments.IsAmendment(newRequestId is { Length: > 0 } ? newRequestId : entity.RequestId)
            && (dto.NumberOfRooms ?? entity.NumberOfRooms) <= 0)
            return BadRequest("Enter the number of rooms before saving this cancel / extend request.");

        if ((dto.ActionType ?? entity.ActionType) == LodgingRequestActionType.New
            && (dto.NumberOfRooms ?? entity.NumberOfRooms) <= 0)
            return BadRequest("Number of rooms must be greater than 0 for a New lodging request.");

        var conferenceAssigned = dto.NumberConferenceRoomsAssigned ?? entity.NumberConferenceRoomsAssigned;
        if (dto.NumberSingleRoomsAssigned < 0 || dto.NumberDoubleRoomsAssigned < 0 || dto.NumberAdaRoomsAssigned < 0 || conferenceAssigned < 0)
            return BadRequest("Assigned room counts cannot be negative.");
        if (dto.StaffConferenceRoomsNeeded < 0)
            return BadRequest("Conference rooms needed cannot be negative.");
        var lookupError = await LookupCodeValidation.ErrorAsync(_db, LookupCategory.LodgingRequestStatus, "Status", dto.Status, true, ct)
            ?? await LookupCodeValidation.ErrorAsync(_db, LookupCategory.RequestType, "Request Type", dto.ActionType, false, ct);
        if (lookupError is not null) return BadRequest(lookupError);
        if (dto.ContractId is int assignContractId)
        {
            var contract = await _db.Contracts.AsNoTracking().FirstOrDefaultAsync(c => c.Id == assignContractId, ct);
            if (contract is null) return BadRequest("That Contract does not exist.");
            var others = await _db.LodgingRequests.AsNoTracking().Where(l => l.ContractId == assignContractId && l.Id != id).ToListAsync(ct);
            string? Over(string type, int mine, int total, int used) =>
                mine > total - used ? $"Only {Math.Max(0, total - used)} {type} room(s) are still available on this Contract." : null;
            var overError =
                Over("Single", dto.NumberSingleRoomsAssigned, contract.SingleRoomCount, others.Sum(l => l.NumberSingleRoomsAssigned))
                ?? Over("Double", dto.NumberDoubleRoomsAssigned, contract.DoubleRoomCount, others.Sum(l => l.NumberDoubleRoomsAssigned))
                ?? Over("ADA", dto.NumberAdaRoomsAssigned, contract.AdaRoomCount, others.Sum(l => l.NumberAdaRoomsAssigned))
                ?? Over("Conference", conferenceAssigned, contract.ConferenceRoomCount, others.Sum(l => l.NumberConferenceRoomsAssigned));
            if (overError is not null) return BadRequest(overError);
        }

        if (dto.RequestorName is not null) entity.RequestorName = string.IsNullOrWhiteSpace(dto.RequestorName) ? null : dto.RequestorName.Trim();
        entity.RequestorEmail = dto.RequestorEmail;
        entity.RequestDate = dto.RequestDate;
        entity.Status = dto.Status;
        entity.Notes = dto.Notes;
        entity.HotelId = dto.HotelId;
        entity.ContractId = dto.ContractId;
        entity.NumberSingleRoomsAssigned = dto.NumberSingleRoomsAssigned;
        entity.NumberDoubleRoomsAssigned = dto.NumberDoubleRoomsAssigned;
        entity.NumberAdaRoomsAssigned = dto.NumberAdaRoomsAssigned;
        entity.NumberConferenceRoomsAssigned = conferenceAssigned;
        entity.NumberOfPeople = dto.NumberOfPeople;
        if (dto.NumberOfRooms is not null) entity.NumberOfRooms = dto.NumberOfRooms.Value;
        entity.NeedsAdaRoom = dto.NeedsAdaRoom;
        entity.LengthOfStayDays = dto.ActionType == LodgingRequestActionType.Cancellation ? 0 : dto.LengthOfStayDays;
        entity.StaffRoomsNeeded = dto.StaffRoomsNeeded;
        entity.StaffAdaRoomsNeeded = dto.StaffAdaRoomsNeeded;
        if (dto.StaffConferenceRoomsNeeded is int conferenceNeeded) entity.StaffConferenceRoomsNeeded = conferenceNeeded;
        // Derived from Status, not independently settable: on the reservation
        // report exactly while the request is still New.
        entity.IncludeOnReservationReport = dto.IncludeOnReservationReport ?? dto.Status == LodgingRequestStatus.New;
        if (dto.ActionType is not null) entity.ActionType = dto.ActionType;
        if (dto.DisasterResponseId is not null) entity.DisasterResponseId = dto.DisasterResponseId.Value;
        if (dto.IsStaff == true)
        {
            entity.ClientId = null;
            entity.StaffRequestNumber = dto.StaffRequestNumber;
        }
        else if (dto.IsStaff == false && dto.ClientId is not null)
        {
            entity.ClientId = dto.ClientId;
            entity.StaffRequestNumber = null;
        }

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
        var entity = await _db.LodgingRequests.FindAsync([id], ct);
        if (entity is null || entity.IsHidden) return NotFound();


        // Deleting hides the request: an admin can view and restore it from Deleted Items.
        entity.IsHidden = true;
        entity.HiddenAtUtc = DateTime.UtcNow;
        entity.HiddenBy = _currentUser.UserName;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }
}
