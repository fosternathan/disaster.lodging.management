using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Application.Validation;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static LodgingOps.Api.Services.Outcomes;

namespace LodgingOps.Api.Services;

/// <summary>Extension and cancellation amendments: the date and room rules, the new Contract version, and moving Lodging Requests onto it.</summary>
public class ContractAmendmentService
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IRequestIdGenerator _requestIdGenerator;
    private readonly ContractWriter _writer;
    private readonly ILogger<ContractAmendmentService> _logger;

    public ContractAmendmentService(IApplicationDbContext db, ICurrentUserService currentUser, IRequestIdGenerator requestIdGenerator, ContractWriter writer,
        ILogger<ContractAmendmentService>? logger = null)
    {
        _db = db;
        _currentUser = currentUser;
        _requestIdGenerator = requestIdGenerator;
        _writer = writer;
        _logger = logger ?? NullLogger<ContractAmendmentService>.Instance;
    }

    public async Task<Outcome<AmendmentRequestIdPreviewDto>> PreviewRequestIdAsync(int contractId, int? lodgingRequestId, string actionType, CancellationToken ct)
    {
        if (actionType is not (LodgingRequestActionType.Extension or LodgingRequestActionType.Cancellation))
            return BadRequest("Action type must be Extension or Cancellation.");

        var contract = await _db.Contracts.AsNoTracking().FirstOrDefaultAsync(c => c.Id == contractId, ct);
        if (contract is null) return NotFound();

        var templateRequest = lodgingRequestId is int selectedId
            ? await _db.LodgingRequests.Include(l => l.Client).Include(l => l.DisasterResponse)
                .FirstOrDefaultAsync(l => l.Id == selectedId
                    && l.DisasterResponseId == contract.DisasterResponseId
                    && l.ActionType == actionType, ct)
            : null;

        if (lodgingRequestId is not null && templateRequest is null)
            return BadRequest("Select a Lodging Request with the same Disaster Response and operation.");

        templateRequest ??= await _db.LodgingRequests
            .Include(l => l.Client)
            .Include(l => l.DisasterResponse)
            .Where(l => l.Contract != null
                && l.Contract.ContractId == contract.ContractId
                && l.DisasterResponseId == contract.DisasterResponseId)
            .OrderBy(l => l.ActionType == LodgingRequestActionType.New ? 0 : 1)
            .ThenBy(l => l.RequestDate)
            .ThenBy(l => l.Id)
            .FirstOrDefaultAsync(ct);

        if (templateRequest is null)
            return BadRequest("This Contract has no Lodging Request to use as a template.");

        var disasterResponse = templateRequest.DisasterResponse!;
        var requestId = templateRequest.ClientId is int
            ? await _requestIdGenerator.GenerateClientRequestIdAsync(disasterResponse.Id, disasterResponse.DroNumber, templateRequest.Client!.LastName, ct)
            : await _requestIdGenerator.GenerateStaffRequestIdAsync(disasterResponse.Id, disasterResponse.DroNumber, ct);

        return new AmendmentRequestIdPreviewDto(requestId, templateRequest.RequestId);
    }

    public async Task<Outcome<ContractDto>> AmendAsync(int contractId, CreateContractAmendmentDto dto, bool preview, CancellationToken ct)
    {
        if (dto.ActionType is not (LodgingRequestActionType.Extension or LodgingRequestActionType.Cancellation))
            return BadRequest("Action type must be Extension or Cancellation.");
        if (dto.EndDate < dto.StartDate) return BadRequest("End date cannot be before start date.");

        var previous = await _db.Contracts.WithTaxes()
            .Include(c => c.LodgingRequests).ThenInclude(l => l.Client)
            .Include(c => c.LodgingRequests).ThenInclude(l => l.DisasterResponse)
            .Include(c => c.AdditionalLodgingRequests)
            .FirstOrDefaultAsync(c => c.Id == contractId, ct);
        if (previous is null) return NotFound();

        // An edited draft is held to the same date and room rules as the amend dialog.
        var edits = preview ? null : dto.Edits;
        if (edits is not null)
        {
            edits = edits with { DisasterResponseId = previous.DisasterResponseId, HotelId = previous.HotelId, RowVersion = null };
            var editError = ContractWriter.Validate(edits) ?? await _writer.ValidateLookupsAsync(edits, ct) ?? await _writer.ValidateTaxesAsync(edits, ct);
            if (editError is not null) return BadRequest(editError);
            dto = dto with
            {
                StartDate = edits.StartDate,
                EndDate = edits.EndDate,
                RoomDeltaSingle = edits.SingleRoomCount - previous.SingleRoomCount,
                RoomDeltaDouble = edits.DoubleRoomCount - previous.DoubleRoomCount,
                RoomDeltaAda = edits.AdaRoomCount - previous.AdaRoomCount,
                RoomDeltaConference = edits.ConferenceRoomCount - previous.ConferenceRoomCount,
            };
            if (dto.EndDate < dto.StartDate) return BadRequest("End date cannot be before start date.");
        }

        // Date rules ported from the canvas app's amend dialog.
        if (dto.ActionType == LodgingRequestActionType.Extension)
        {
            if (dto.EndDate <= previous.EndDate) return BadRequest("New End date must be after the current end date.");
        }
        else
        {
            if (dto.StartDate < previous.StartDate || dto.StartDate >= previous.EndDate)
                return BadRequest("New start date must be after the current start date and before the existing end date.");
            if (dto.EndDate > previous.EndDate) return BadRequest("New End Date cannot be after the current end date.");
        }

        if (dto.RoomDeltaSingle > 0 || dto.RoomDeltaDouble > 0 || dto.RoomDeltaAda > 0 || dto.RoomDeltaConference > 0)
        {
            return BadRequest("Extension and Cancellation amendments can only reduce room counts. Create a new Contract to add rooms.");
        }
        var singleRoomCount = previous.SingleRoomCount + dto.RoomDeltaSingle;
        var doubleRoomCount = previous.DoubleRoomCount + dto.RoomDeltaDouble;
        var adaRoomCount = previous.AdaRoomCount + dto.RoomDeltaAda;
        var conferenceRoomCount = previous.ConferenceRoomCount + dto.RoomDeltaConference;
        if (singleRoomCount < 0 || doubleRoomCount < 0 || adaRoomCount < 0 || conferenceRoomCount < 0)
            return BadRequest("Cannot cancel more rooms than the current Contract contains.");

        // The new room counts can't drop below what is already assigned to requests on this Contract. The assigned
        // counts have to be reduced on those requests first. (The amendment's own request is zeroed out below.)
        var assignedElsewhere = previous.LodgingRequests.Where(l => l.Id != dto.LodgingRequestId).ToList();
        var overAssigned =
            Under("Single", singleRoomCount, assignedElsewhere.Sum(l => Math.Max(0, l.NumberSingleRoomsAssigned)))
            ?? Under("Double", doubleRoomCount, assignedElsewhere.Sum(l => Math.Max(0, l.NumberDoubleRoomsAssigned)))
            ?? Under("ADA", adaRoomCount, assignedElsewhere.Sum(l => Math.Max(0, l.NumberAdaRoomsAssigned)))
            ?? Under("Conference", conferenceRoomCount, assignedElsewhere.Sum(l => Math.Max(0, l.NumberConferenceRoomsAssigned)));
        if (overAssigned is not null) return BadRequest(overAssigned);

        var sourceRequest = dto.LodgingRequestId is int lodgingRequestId
            ? await _db.LodgingRequests.Include(l => l.Client).Include(l => l.DisasterResponse)
                .FirstOrDefaultAsync(l => l.Id == lodgingRequestId
                    && l.DisasterResponseId == previous.DisasterResponseId
                    && l.ActionType == dto.ActionType, ct)
            : null;
        if (dto.LodgingRequestId is not null && sourceRequest is null)
            return BadRequest("Select a Lodging Request with the same Disaster Response and operation.");

        if (!dto.GenerateNewRequestId && sourceRequest is null)
            return BadRequest("Select a Lodging Request or choose Generate Request ID.");

        var templateRequest = sourceRequest ?? await _db.LodgingRequests
            .Include(l => l.Client)
            .Include(l => l.DisasterResponse)
            .Where(l => l.Contract != null
                && l.Contract.ContractId == previous.ContractId
                && l.DisasterResponseId == previous.DisasterResponseId)
            .OrderBy(l => l.ActionType == LodgingRequestActionType.New ? 0 : 1)
            .ThenBy(l => l.RequestDate)
            .ThenBy(l => l.Id)
            .FirstOrDefaultAsync(ct);

        if (dto.GenerateNewRequestId && templateRequest is null)
            return BadRequest("This Contract has no Lodging Request to use as a template. Attach an original request before generating a new Request ID.");

        var requestForAmendment = sourceRequest!;
        if (dto.GenerateNewRequestId)
        {
            var requestTemplate = templateRequest!;
            var disasterResponse = requestTemplate.DisasterResponse!;
            var suggestedRequestId = requestTemplate.ClientId is int clientId
                ? await _requestIdGenerator.GenerateClientRequestIdAsync(disasterResponse.Id, disasterResponse.DroNumber, requestTemplate.Client!.LastName, ct)
                : await _requestIdGenerator.GenerateStaffRequestIdAsync(disasterResponse.Id, disasterResponse.DroNumber, ct);
            var newRequestId = string.IsNullOrWhiteSpace(dto.GeneratedRequestId)
                ? suggestedRequestId
                : dto.GeneratedRequestId.Trim();
            if (newRequestId.Length > 50)
                return BadRequest("Request ID cannot exceed 50 characters.");
            if (await _db.LodgingRequests.AnyAsync(l => l.RequestId == newRequestId, ct))
                return Conflict("That Request ID is already in use. Generate another ID or edit it to a unique value.");
            requestForAmendment = new LodgingRequest
            {
                RequestId = newRequestId,
                DisasterResponseId = disasterResponse.Id,
                DisasterResponse = disasterResponse,
                ClientId = requestTemplate.ClientId,
                Client = requestTemplate.Client,
                RequestorName = requestTemplate.RequestorName,
                RequestorEmail = requestTemplate.RequestorEmail,
                ActionType = dto.ActionType,
                Notes = dto.ChangeDescription.Trim(),
                HotelId = previous.HotelId,
                NumberOfPeople = requestTemplate.NumberOfPeople,
                NumberOfRooms = requestTemplate.NumberOfRooms,
                NeedsAdaRoom = requestTemplate.NeedsAdaRoom,
                LengthOfStayDays = dto.ActionType == LodgingRequestActionType.Cancellation ? 0 : requestTemplate.LengthOfStayDays,
                StaffRequestNumber = requestTemplate.StaffRequestNumber,
                StaffRoomsNeeded = requestTemplate.StaffRoomsNeeded,
                StaffAdaRoomsNeeded = requestTemplate.StaffAdaRoomsNeeded,
                StaffConferenceRoomsNeeded = requestTemplate.StaffConferenceRoomsNeeded,
                IncludeOnReservationReport = true,
            };
        }

        var maxVersion = await _db.Contracts.Where(c => c.ContractId == previous.ContractId)
            .Select(c => (int?)c.Version).MaxAsync(ct);
        var amended = previous.CreateNextVersion((maxVersion ?? previous.Version) + 1);
        amended.ChangeDescription = BuildAmendmentDescription(previous, dto.ChangeDescription, singleRoomCount, doubleRoomCount, adaRoomCount, conferenceRoomCount);
        amended.StartDate = dto.StartDate;
        amended.EndDate = dto.EndDate;
        amended.SingleRoomCount = singleRoomCount;
        amended.DoubleRoomCount = doubleRoomCount;
        amended.AdaRoomCount = adaRoomCount;
        amended.ConferenceRoomCount = conferenceRoomCount;
        if (preview) return amended.ToDto(_currentUser.IsAdmin);
        if (edits is not null) ContractWriter.Apply(amended, edits, await _writer.PaymentLookupAsync(edits.PaymentMethod, ct));
        // The previous version is closed off where the new version starts.
        previous.EndDate = dto.StartDate;
        _db.Contracts.Add(amended);
        await _db.SaveChangesAsync(ct);

        // Every other request on the previous version moves forward onto the new one.
        var carriedForward = previous.LodgingRequests.Where(l => !ReferenceEquals(l, requestForAmendment) && l.Id != requestForAmendment.Id).ToList();
        foreach (var carried in carriedForward) carried.ContractId = amended.Id;
        // Requests only additionally attached to the previous version move forward too.
        var amendmentLink = previous.AdditionalLodgingRequests.FirstOrDefault(a => a.LodgingRequestId == requestForAmendment.Id);
        foreach (var link in previous.AdditionalLodgingRequests.Where(a => a != amendmentLink)) link.ContractId = amended.Id;

        // The amendment's own request is stamped today so it is the newest request on the new version,
        // records the room change against the new version and is in progress.
        if (requestForAmendment.ContractId is null || requestForAmendment.ContractId == previous.Id)
            requestForAmendment.ContractId = amended.Id;
        else if (amendmentLink is not null)
            amendmentLink.ContractId = amended.Id; // its primary Contract is another one, so it stays an additional attachment
        else
            _db.ContractLodgingRequests.Add(new ContractLodgingRequest { ContractId = amended.Id, LodgingRequestId = requestForAmendment.Id });
        requestForAmendment.RequestDate = DateOnly.FromDateTime(DateTime.UtcNow);
        // The reduction lives on the new Contract version's room counts. A request can never have a negative number
        // of rooms assigned to a hotel, so the amendment's own request is zeroed out rather than holding the delta.
        requestForAmendment.NumberSingleRoomsAssigned = 0;
        requestForAmendment.NumberDoubleRoomsAssigned = 0;
        requestForAmendment.NumberAdaRoomsAssigned = 0;
        requestForAmendment.NumberConferenceRoomsAssigned = 0;
        requestForAmendment.Status = LodgingRequestStatus.InProgress;
        if (dto.GenerateNewRequestId) _db.LodgingRequests.Add(requestForAmendment);
        await _db.SaveChangesAsync(ct);

        amended.Hotel = await _db.Hotels.FindAsync([amended.HotelId], ct);
        amended.DisasterResponse = await _db.DisasterResponses.FindAsync([amended.DisasterResponseId], ct);
        amended.LodgingRequests = [.. carriedForward, requestForAmendment];
        _logger.LogInformation("Contract {ContractId} amended to v{Version} ({ActionType}, request {RequestId}) by {User}: {ChangeDescription}",
            amended.ContractId, amended.Version, dto.ActionType, requestForAmendment.RequestId, _currentUser.UserName, amended.ChangeDescription);
        return Outcome<ContractDto>.Created(amended.ToDto(_currentUser.IsAdmin));
    }

    /// <summary>
    /// The next version of a Contract with the same terms, from <paramref name="startDate"/> to the current end date (the
    /// canvas app's "Duplicate"). The version duplicated is closed off at that date and its Lodging Requests move forward.
    /// Signed dates, documents and links stay on the version they belong to.
    /// </summary>
    public async Task<Outcome<ContractDto>> DuplicateAsync(int contractId, DateOnly startDate, CancellationToken ct)
    {
        var previous = await _db.Contracts.WithTaxes()
            .Include(c => c.LodgingRequests)
            .Include(c => c.AdditionalLodgingRequests)
            .FirstOrDefaultAsync(c => c.Id == contractId && !c.IsHidden, ct);
        if (previous is null) return NotFound();

        var maxVersion = await _db.Contracts.Where(c => c.ContractId == previous.ContractId).MaxAsync(c => c.Version, ct);
        if (previous.Version != maxVersion) return BadRequest("Only the latest version of a contract can be duplicated.");
        if (startDate < previous.StartDate || startDate > previous.EndDate)
            return BadRequest("The new start date must be within the current contract dates.");

        var next = previous.CreateNextVersion(maxVersion + 1);
        next.StartDate = startDate;
        previous.EndDate = startDate;
        _db.Contracts.Add(next);
        await _db.SaveChangesAsync(ct);

        var carried = previous.LodgingRequests.ToList();
        foreach (var request in carried) request.ContractId = next.Id;
        foreach (var link in previous.AdditionalLodgingRequests.ToList()) link.ContractId = next.Id;
        await _db.SaveChangesAsync(ct);

        next.Hotel = await _db.Hotels.FindAsync([next.HotelId], ct);
        next.DisasterResponse = await _db.DisasterResponses.FindAsync([next.DisasterResponseId], ct);
        next.LodgingRequests = carried;
        _logger.LogInformation("Contract {ContractId} duplicated as v{Version} by {User}.", next.ContractId, next.Version, _currentUser.UserName);
        return Outcome<ContractDto>.Created(next.ToDto(_currentUser.IsAdmin));
    }

    private static string? Under(string roomType, int newCount, int assigned) =>
        newCount < assigned
            ? $"Cannot reduce {roomType} rooms to {newCount}: {assigned} are already assigned to Lodging Requests on this Contract. Reduce the assigned rooms first."
            : null;

    public async Task<Outcome<ContractAmendmentDto>> UpdateAsync(int contractId, int amendmentId, UpdateContractAmendmentDto dto, CancellationToken ct)
    {
        if (dto.EndDate < dto.StartDate) return BadRequest("End date cannot be before start date.");

        var entity = await _db.ContractAmendments.Include(a => a.LodgingRequest)
            .Include(a => a.Contract).ThenInclude(c => c!.DisasterResponse)
            .FirstOrDefaultAsync(a => a.Id == amendmentId && a.ContractId == contractId, ct);
        if (entity is null) return NotFound();

        entity.ChangeDescription = dto.ChangeDescription;
        entity.StartDate = dto.StartDate;
        entity.EndDate = dto.EndDate;
        await _db.SaveChangesAsync(ct);
        return entity.ToDto();
    }

    // Removes the amendment record only — it does not revert the room-count
    // change its triggering Lodging Request already applied to the Contract,
    // the same way deleting a Contract doesn't undo anything beyond itself.
    public async Task<Outcome<bool>> DeleteAsync(int contractId, int amendmentId, CancellationToken ct)
    {
        var entity = await _db.ContractAmendments.FirstOrDefaultAsync(a => a.Id == amendmentId && a.ContractId == contractId, ct);
        if (entity is null) return NotFound();

        _db.ContractAmendments.Remove(entity);
        await _db.SaveChangesAsync(ct);
        return true;
    }

    private static string BuildAmendmentDescription(
        Contract previous,
        string? userDescription,
        int singleRoomCount,
        int doubleRoomCount,
        int adaRoomCount,
        int conferenceRoomCount)
    {
        var changes = new List<string>();
        static string FormatRoomChange(string label, int oldCount, int newCount) =>
            $"{label}: {oldCount} to {newCount}";

        if (singleRoomCount != previous.SingleRoomCount) changes.Add(FormatRoomChange("Single rooms", previous.SingleRoomCount, singleRoomCount));
        if (doubleRoomCount != previous.DoubleRoomCount) changes.Add(FormatRoomChange("Double rooms", previous.DoubleRoomCount, doubleRoomCount));
        if (adaRoomCount != previous.AdaRoomCount) changes.Add(FormatRoomChange("ADA rooms", previous.AdaRoomCount, adaRoomCount));
        if (conferenceRoomCount != previous.ConferenceRoomCount) changes.Add(FormatRoomChange("Conference rooms", previous.ConferenceRoomCount, conferenceRoomCount));
        if (!string.IsNullOrWhiteSpace(userDescription)) changes.Add(userDescription.Trim());

        return changes.Count == 0 ? "Contract terms updated" : string.Join("; ", changes);
    }
}
