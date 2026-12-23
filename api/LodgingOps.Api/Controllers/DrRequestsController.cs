using LodgingOps.Api.Auth;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>
/// The DR-only user's whole surface: pick an assigned Disaster Response, submit a lodging request, and
/// follow the status of every submission on their DRs. Submissions cannot be edited or deleted here.
/// </summary>
[ApiController]
[AllowDrUser]
[Route("api/dr-requests")]
public class DrRequestsController(IApplicationDbContext db, ICurrentUserService currentUser, IRequestIdGenerator requestIds) : ControllerBase
{
    private static readonly string[] ClientTypes =
        [LodgingRequestActionType.New, LodgingRequestActionType.Extension, LodgingRequestActionType.LockOut, LodgingRequestActionType.CheckOut, LodgingRequestActionType.RoomHotelMove];
    private static readonly string[] StaffTypes = [LodgingRequestActionType.New, LodgingRequestActionType.Modification];

    private string Email => currentUser.UserName.Trim().ToLowerInvariant();

    /// <summary>Only DR users use this API; staff have the full screens.</summary>
    private bool IsDrUser => currentUser.Role == AppRole.DrUser;

    /// <summary>The disaster responses the caller may see: only those they are assigned to, including an Admin acting as DR User.</summary>
    private IQueryable<int> AssignedDrIds() =>
        db.DisasterResponseUsers.AsNoTracking().Where(u => u.UserEmail == Email).Select(u => u.DisasterResponseId);

    /// <summary>The open Disaster Responses the caller is assigned to.</summary>
    [HttpGet("disaster-responses")]
    public async Task<ActionResult<List<DrDisasterResponseDto>>> GetDisasterResponses(CancellationToken ct)
    {
        if (!IsDrUser) return StatusCode(StatusCodes.Status403Forbidden);
        var ids = AssignedDrIds();
        var items = await db.DisasterResponses.AsNoTracking()
            .Where(d => ids.Contains(d.Id) && d.Status == DisasterResponseStatus.Open)
            .OrderBy(d => d.FiscalYear).ThenBy(d => d.DrNumber).ToListAsync(ct);
        return items.Select(d => new DrDisasterResponseDto(d.Id, d.DroNumber, d.Name, d.AllowStaffRequests, d.AllowClientRequests)).ToList();
    }

    /// <summary>Existing clients on one of the caller's Disaster Responses, to pick the Head of Household.</summary>
    [HttpGet("clients")]
    public async Task<ActionResult<List<DrClientOptionDto>>> GetClients([FromQuery] int disasterResponseId, CancellationToken ct)
    {
        if (!IsDrUser) return StatusCode(StatusCodes.Status403Forbidden);
        if (!await AssignedDrIds().ContainsAsync(disasterResponseId, ct)) return StatusCode(StatusCodes.Status403Forbidden);
        return await db.Clients.AsNoTracking().Where(c => c.DisasterResponseId == disasterResponseId)
            .OrderBy(c => c.LastName).ThenBy(c => c.FirstName)
            .Select(c => new DrClientOptionDto(c.Id, c.FirstName, c.LastName)).ToListAsync(ct);
    }

    /// <summary>Every submission on the caller's Disaster Responses (not just their own).</summary>
    [HttpGet]
    public async Task<ActionResult<List<DrRequestDto>>> GetAll([FromQuery] int? disasterResponseId, CancellationToken ct)
    {
        if (!IsDrUser) return StatusCode(StatusCodes.Status403Forbidden);
        var ids = AssignedDrIds();
        var query = Visible(ids);
        if (disasterResponseId is int dr) query = query.Where(l => l.DisasterResponseId == dr);
        var items = await query.OrderByDescending(l => l.CreatedAtUtc).ToListAsync(ct);
        return items.Select(ToDto).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<DrRequestDto>> GetById(int id, CancellationToken ct)
    {
        if (!IsDrUser) return StatusCode(StatusCodes.Status403Forbidden);
        var item = await Visible(AssignedDrIds()).FirstOrDefaultAsync(l => l.Id == id, ct);
        return item is null ? NotFound() : ToDto(item);
    }

    [HttpPost]
    [EnableRateLimiting(RateLimiting.Heavy)]
    public async Task<ActionResult<DrRequestDto>> Submit(SubmitDrRequestDto dto, CancellationToken ct)
    {
        if (!IsDrUser) return StatusCode(StatusCodes.Status403Forbidden);
        if (!await AssignedDrIds().ContainsAsync(dto.DisasterResponseId, ct)) return StatusCode(StatusCodes.Status403Forbidden);

        var dr = await db.DisasterResponses.FirstOrDefaultAsync(d => d.Id == dto.DisasterResponseId, ct);
        if (dr is null) return NotFound();
        if (dr.Status != DisasterResponseStatus.Open) return BadRequest("That Disaster Response is closed.");
        if (dto.IsStaff && !dr.AllowStaffRequests) return BadRequest("This Disaster Response does not accept Staff requests.");
        if (!dto.IsStaff && !dr.AllowClientRequests) return BadRequest("This Disaster Response does not accept Client requests.");
        if (!(dto.IsStaff ? StaffTypes : ClientTypes).Contains(dto.ActionType)) return BadRequest("That request type is not available.");
        if (dto.Intake is null) return BadRequest("Request details are required.");
        if (string.IsNullOrWhiteSpace(dto.Intake.SubmitterName)) return BadRequest("Your name is required.");
        if (dto.LengthOfStayDays < 0 || dto.NumberOfRooms < 0 || dto.StaffConferenceRoomsNeeded < 0) return BadRequest("Counts cannot be negative.");

        var entity = new LodgingRequest
        {
            DisasterResponseId = dr.Id,
            RequestorName = dto.Intake.SubmitterName.Trim(),
            RequestorEmail = currentUser.UserName,
            RequestDate = dto.RequestDate,
            ActionType = dto.ActionType,
            Status = LodgingRequestStatus.Validate,
            IncludeOnReservationReport = false,
            NeedsAdaRoom = dto.NeedsAdaRoom,
            LengthOfStayDays = dto.LengthOfStayDays,
            Intake = ToEntity(dto.Intake),
        };

        if (dto.IsStaff)
        {
            if (string.IsNullOrWhiteSpace(dto.Intake.ResponderNames)) return BadRequest("Responder name(s) are required.");
            if (string.IsNullOrWhiteSpace(dto.Intake.GroupActivity)) return BadRequest("Group / Activity is required.");
            var responders = dto.Intake.ResponderNames.Split(['\n', ',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Length;
            entity.StaffRoomsNeeded = Math.Max(1, responders);
            // Beds do not set Nbr. Rooms; it is entered separately.
            entity.NumberOfRooms = 0;
            entity.StaffConferenceRoomsNeeded = dto.StaffConferenceRoomsNeeded;
            entity.RequestId = await requestIds.GenerateStaffRequestIdAsync(dr.Id, dr.DroNumber, ct);
        }
        else
        {
            Client client;
            if (dto.ClientId is int clientId)
            {
                var existing = await db.Clients.FirstOrDefaultAsync(c => c.Id == clientId && c.DisasterResponseId == dr.Id, ct);
                if (existing is null) return BadRequest("That client is not on this Disaster Response.");
                client = existing;
            }
            else if (dto.NewClient is { } nc && !string.IsNullOrWhiteSpace(nc.FirstName) && !string.IsNullOrWhiteSpace(nc.LastName))
            {
                client = new Client
                {
                    DisasterResponseId = dr.Id,
                    FirstName = nc.FirstName.Trim(),
                    LastName = nc.LastName.Trim(),
                    RcCareCaseNumber = nc.RcCareCaseNumber?.Trim(),
                    NumberOfPeople = nc.NumberOfPeople,
                    NumberOfPets = nc.NumberOfPets,
                    PetTypes = nc.PetTypes,
                    NumberOfVehicles = nc.NumberOfVehicles,
                    NumberOfRooms = Math.Max(1, dto.NumberOfRooms),
                    NeedsAdaRoom = dto.NeedsAdaRoom,
                    LengthOfStayDays = Math.Max(1, dto.LengthOfStayDays),
                    CurrentLocation = dto.Intake.CurrentLocation,
                    Status = ClientStatus.New,
                };
                db.Clients.Add(client);
            }
            else
            {
                return BadRequest("Select the Head of Household, or enter their first and last name.");
            }

            entity.Client = client;
            entity.NumberOfRooms = Math.Max(1, dto.NumberOfRooms);
            entity.NumberOfPeople = client.NumberOfPeople;
            entity.RequestId = await requestIds.GenerateClientRequestIdAsync(dr.Id, dr.DroNumber, client.LastName, ct);
        }

        // Everything the form collected goes into the request's Notes so staff see the whole submission.
        entity.Notes = DrRequestNoteBuilder.Build(dto, currentUser.UserName, entity.Client is null ? null : $"{entity.Client.LastName}, {entity.Client.FirstName}");

        db.LodgingRequests.Add(entity);
        await db.SaveChangesAsync(ct);

        entity.DisasterResponse = dr;
        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, ToDto(entity));
    }

    private IQueryable<LodgingRequest> Visible(IQueryable<int> assignedDrIds) =>
        db.LodgingRequests.AsNoTracking()
            .Include(l => l.Client).Include(l => l.Hotel).Include(l => l.DisasterResponse).Include(l => l.Intake)
            .Where(l => assignedDrIds.Contains(l.DisasterResponseId));

    private static LodgingRequestIntake ToEntity(DrRequestIntakeDto i) => new()
    {
        SubmitterName = i.SubmitterName?.Trim(),
        SubmitterPhone = i.SubmitterPhone?.Trim(),
        IsNewClient = i.IsNewClient,
        CurrentLocation = i.CurrentLocation,
        CurrentRoomNumber = i.CurrentRoomNumber,
        DesiredLocation = i.DesiredLocation,
        EventDate = i.EventDate,
        EventReason = i.EventReason,
        ExtensionDays = i.ExtensionDays,
        MultiRoomReason = i.MultiRoomReason,
        MultiRoomSupportingReason = i.MultiRoomSupportingReason,
        ResponderNames = i.ResponderNames,
        GroupActivity = i.GroupActivity,
        NewWorkLocation = i.NewWorkLocation,
        NightsOrCheckOut = i.NightsOrCheckOut,
        SleptLastNight = i.SleptLastNight,
        NightShift = i.NightShift,
        AirTravel = i.AirTravel,
        Airport = i.Airport,
        FlightDeparture = i.FlightDeparture,
    };

    private static DrRequestDto ToDto(LodgingRequest l) => new(
        l.Id, l.RequestId, l.DisasterResponseId, l.DisasterResponse is null ? null : $"{l.DisasterResponse.DroNumber} — {l.DisasterResponse.Name}",
        l.ClientId is null, l.Client is null ? null : $"{l.Client.LastName}, {l.Client.FirstName}",
        l.ActionType, l.Status, l.RequestDate, l.NumberOfRooms, l.NeedsAdaRoom, l.LengthOfStayDays, l.Notes, l.Hotel?.Name,
        l.CreatedBy, l.CreatedAtUtc,
        l.Intake is null ? null : new DrRequestIntakeDto(
            l.Intake.SubmitterName, l.Intake.SubmitterPhone, l.Intake.IsNewClient, l.Intake.CurrentLocation, l.Intake.CurrentRoomNumber,
            l.Intake.DesiredLocation, l.Intake.EventDate, l.Intake.EventReason, l.Intake.ExtensionDays, l.Intake.MultiRoomReason,
            l.Intake.MultiRoomSupportingReason, l.Intake.ResponderNames, l.Intake.GroupActivity, l.Intake.NewWorkLocation,
            l.Intake.NightsOrCheckOut, l.Intake.SleptLastNight, l.Intake.NightShift, l.Intake.AirTravel, l.Intake.Airport,
            l.Intake.FlightDeparture));
}
