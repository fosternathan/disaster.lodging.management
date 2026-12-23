using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace LodgingOps.Infrastructure.Services;

public class LodgingRequestService : ILodgingRequestService
{
    private readonly IApplicationDbContext _db;
    private readonly IRequestIdGenerator _requestIdGenerator;
    private readonly ILogger<LodgingRequestService> _logger;

    // The logger is optional so unit tests can construct the service without one; DI always supplies it.
    public LodgingRequestService(IApplicationDbContext db, IRequestIdGenerator requestIdGenerator, ILogger<LodgingRequestService>? logger = null)
    {
        _db = db;
        _requestIdGenerator = requestIdGenerator;
        _logger = logger ?? NullLogger<LodgingRequestService>.Instance;
    }

    public async Task<LodgingRequestDto> CreateAsync(CreateLodgingRequestDto dto, CancellationToken cancellationToken)
    {
        var disasterResponse = await _db.DisasterResponses.FindAsync([dto.DisasterResponseId], cancellationToken)
            ?? throw new InvalidOperationException($"Disaster Response {dto.DisasterResponseId} not found.");

        if (disasterResponse.Status != DisasterResponseStatus.Open)
            throw new InvalidOperationException("Cannot create a Lodging Request against a closed Disaster Response.");

        Client? client = null;
        if (dto.ClientId is int clientId)
        {
            client = await _db.Clients.FindAsync([clientId], cancellationToken)
                ?? throw new InvalidOperationException($"Client {clientId} not found.");
        }

        var lookupError = await LookupCodeValidation.ErrorAsync(_db, LookupCategory.LodgingRequestStatus, "Status", dto.Status, false, cancellationToken)
            ?? await LookupCodeValidation.ErrorAsync(_db, LookupCategory.RequestType, "Request Type", dto.ActionType, false, cancellationToken);
        if (lookupError is not null) throw new InvalidOperationException(lookupError);

        // A user-edited Request Id wins over the generated one.
        string? userRequestId = null;
        if (!string.IsNullOrWhiteSpace(dto.RequestId))
        {
            userRequestId = dto.RequestId.Trim();
            if (userRequestId.Length > 50)
                throw new InvalidOperationException("Request ID cannot exceed 50 characters.");
            if (await _db.LodgingRequests.AnyAsync(l => l.RequestId == userRequestId, cancellationToken))
                throw new InvalidOperationException("That Request ID is already in use. Use Generate Id or edit it to a unique value.");
        }

        // A generated Request Id is the next number after the highest one saved. Two requests created at the same moment can be
        // given the same number; the unique index on RequestId rejects the second, so generate again rather than failing.
        LodgingRequest entity;
        for (var attempt = 1; ; attempt++)
        {
            var requestId = userRequestId ?? (client is null
                ? await _requestIdGenerator.GenerateStaffRequestIdAsync(disasterResponse.Id, disasterResponse.DroNumber, cancellationToken, dto.StaffRequestNumber)
                : await _requestIdGenerator.GenerateClientRequestIdAsync(disasterResponse.Id, disasterResponse.DroNumber, client.LastName, cancellationToken));

            entity = NewEntity(dto, requestId, disasterResponse.Id);
            _db.LodgingRequests.Add(entity);
            try
            {
                await _db.SaveChangesAsync(cancellationToken);
                break;
            }
            catch (DbUpdateException ex) when (userRequestId is null && attempt < MaxRequestIdAttempts)
            {
                _logger.LogWarning(ex, "Request Id {RequestId} was taken by another save; generating a new one (attempt {Attempt}).", requestId, attempt);
                _db.Entry(entity).State = EntityState.Detached;
            }
        }

        _logger.LogInformation("Lodging Request {RequestId} created ({RequestKind}) for Disaster Response {DisasterResponseId}.",
            entity.RequestId, client is null ? "Staff" : "Client", disasterResponse.Id);

        entity.Client = client;
        entity.DisasterResponse = disasterResponse;
        if (dto.HotelId is int hotelId)
        {
            entity.Hotel = await _db.Hotels.FindAsync([hotelId], cancellationToken);
        }

        return entity.ToDto();
    }

    private const int MaxRequestIdAttempts = 3;

    private static LodgingRequest NewEntity(CreateLodgingRequestDto dto, string requestId, int disasterResponseId)
    {
        return new LodgingRequest
        {
            RequestId = requestId,
            DisasterResponseId = disasterResponseId,
            ClientId = dto.ClientId,
            RequestorName = string.IsNullOrWhiteSpace(dto.RequestorName) ? null : dto.RequestorName.Trim(),
            RequestorEmail = dto.RequestorEmail,
            RequestDate = dto.RequestDate,
            ActionType = dto.ActionType ?? LodgingRequestActionType.New,
            Status = dto.Status ?? LodgingRequestStatus.New,
            IncludeOnReservationReport = dto.IncludeOnReservationReport ?? (dto.Status ?? LodgingRequestStatus.New) == LodgingRequestStatus.New,
            NumberOfRooms = dto.NumberOfRooms ?? 1,
            Notes = dto.Notes,
            HotelId = dto.HotelId,
            NumberOfPeople = dto.NumberOfPeople,
            NeedsAdaRoom = dto.NeedsAdaRoom,
            LengthOfStayDays = dto.ActionType == LodgingRequestActionType.Cancellation ? 0 : dto.LengthOfStayDays,
            StaffRequestNumber = dto.StaffRequestNumber,
            StaffRoomsNeeded = dto.StaffRoomsNeeded,
            StaffAdaRoomsNeeded = dto.StaffAdaRoomsNeeded,
            StaffConferenceRoomsNeeded = dto.StaffConferenceRoomsNeeded,
        };
    }

    public async Task<string?> PreviewRequestIdAsync(int disasterResponseId, int? clientId, CancellationToken cancellationToken, string? vcnNumber = null)
    {
        var dr = await _db.DisasterResponses.AsNoTracking().FirstOrDefaultAsync(d => d.Id == disasterResponseId, cancellationToken);
        if (dr is null) return null;

        if (clientId is not int id)
            return await _requestIdGenerator.GenerateStaffRequestIdAsync(dr.Id, dr.DroNumber, cancellationToken, vcnNumber);

        var client = await _db.Clients.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id && c.DisasterResponseId == disasterResponseId, cancellationToken);
        return client is null ? null : await _requestIdGenerator.GenerateClientRequestIdAsync(dr.Id, dr.DroNumber, client.LastName, cancellationToken);
    }

    public async Task<(LodgingRequestDto NewRequest, ContractDto? Amendment)> CreateCancellationOrExtensionAsync(
        CreateCancellationOrExtensionDto dto, CancellationToken cancellationToken, bool preview = false)
    {
        if (dto.ActionType is not (LodgingRequestActionType.Cancellation or LodgingRequestActionType.Extension))
            throw new InvalidOperationException("ActionType must be Cancellation or Extension.");

        var existing = await _db.LodgingRequests
            .Include(l => l.DisasterResponse)
            .Include(l => l.Client)
            .Include(l => l.Contract).ThenInclude(c => c!.AdditionalTaxes)
            .FirstOrDefaultAsync(l => l.Id == dto.ExistingLodgingRequestId, cancellationToken)
            ?? throw new InvalidOperationException($"Lodging Request {dto.ExistingLodgingRequestId} not found.");

        // Amending an amendment amends the request it came from.
        var baseRequestId = RequestAmendments.BaseRequestId(existing.RequestId);
        if (baseRequestId != existing.RequestId)
        {
            existing = await _db.LodgingRequests
                .Include(l => l.DisasterResponse)
                .Include(l => l.Client)
                .Include(l => l.Contract).ThenInclude(c => c!.AdditionalTaxes)
                .FirstOrDefaultAsync(l => l.DisasterResponseId == existing.DisasterResponseId && l.RequestId == baseRequestId, cancellationToken)
                ?? existing;
        }
        var amendments = (await _db.LodgingRequests.AsNoTracking()
                .Where(l => l.DisasterResponseId == existing.DisasterResponseId && l.RequestId.StartsWith(existing.RequestId + "-A"))
                .ToListAsync(cancellationToken))
            .Where(l => RequestAmendments.IsAmendmentOf(l.RequestId, existing.RequestId))
            .ToList();

        // An extension builds on the latest end date of the request and its earlier extensions.
        var isExtension = dto.ActionType == LodgingRequestActionType.Extension;
        var currentEnd = amendments
            .Where(l => l.ActionType == LodgingRequestActionType.Extension && l.Status != LodgingRequestStatus.Cancelled)
            .Append(existing)
            .Where(l => l.LengthOfStayDays > 0)
            .Select(l => (DateOnly?)l.RequestDate.AddDays(l.LengthOfStayDays))
            .Max();
        var startsOn = isExtension && dto.EffectiveDate is { } from ? from : DateOnly.FromDateTime(DateTime.UtcNow);
        if (isExtension && dto.NewCheckOutDate is { } requested
            && ((dto.EffectiveDate is { } start && requested <= start) || (currentEnd is { } until && requested <= until)))
            throw new InvalidOperationException("The new end date must be after the effective date and the current end date.");
        var endsOn = isExtension ? dto.NewCheckOutDate ?? currentEnd : null;

        // A cancel/extend is a lodging request, so rooms are in the request's own terms:
        // a client request is one client per room (NumberOfRooms); a staff request has
        // standard, ADA and conference room counts. The VCN number is optional, so a request with no
        // client and any staff room count is a staff request too.
        var isStaff = !string.IsNullOrWhiteSpace(existing.StaffRequestNumber)
            || (existing.ClientId is null
                && existing.StaffRoomsNeeded + existing.StaffAdaRoomsNeeded + existing.StaffConferenceRoomsNeeded > 0);
        if (dto.RoomsToCancel < 0 || dto.AdaRoomsToCancel < 0 || dto.ConferenceRoomsToCancel < 0)
            throw new InvalidOperationException("Rooms to cancel cannot be negative.");
        if (dto.AdaRoomsToCancel > 0)
            throw new InvalidOperationException("Cancel / Extend counts rooms, not beds: enter the total in rooms to cancel.");
        if (!isStaff && dto.ConferenceRoomsToCancel > 0)
            throw new InvalidOperationException("Conference rooms can only be cancelled on staff requests.");

        var previousContract = existing.Contract;

        // Generated, not user-entered: "<Action> effective <date>; <rooms>".
        var descriptionParts = new List<string>
        {
            dto.EffectiveDate is { } effective
                ? $"{dto.ActionType} effective {effective:yyyy-MM-dd}"
                : dto.ActionType.ToString(),
        };
        if (dto.RoomsToCancel > 0) descriptionParts.Add($"{dto.RoomsToCancel} room(s) cancelled");
        if (dto.ConferenceRoomsToCancel > 0) descriptionParts.Add($"{dto.ConferenceRoomsToCancel} conference room(s) cancelled");
        var changeDescription = string.Join("; ", descriptionParts);
        var notes = string.IsNullOrWhiteSpace(dto.Notes) ? null : dto.Notes.Trim();

        var requestId = await _requestIdGenerator.GenerateAmendmentRequestIdAsync(existing.DisasterResponseId, existing.RequestId, cancellationToken);

        var newRequest = new LodgingRequest
        {
            RequestId = requestId,
            DisasterResponseId = existing.DisasterResponseId,
            ClientId = existing.ClientId,
            RequestorName = existing.RequestorName,
            RequestorEmail = existing.RequestorEmail,
            RequestDate = startsOn,
            LengthOfStayDays = endsOn is { } end && end > startsOn ? end.DayNumber - startsOn.DayNumber : 0,
            ActionType = dto.ActionType,
            // Mirrors the legacy app's AmendContract path: an Extension row is
            // Completed immediately. A Cancellation is left at whatever
            // DetermineLodgingRequestStatus-equivalent logic would compute —
            // here, New (no contract/rooms of its own), since legacy itself
            // doesn't agree on this across its two different amend code paths.
            Status = dto.ActionType == LodgingRequestActionType.Extension ? LodgingRequestStatus.Completed : LodgingRequestStatus.New,
            // Derived from Status, not a free-standing flag — see Controller.Update's same rule.
            IncludeOnReservationReport = dto.ActionType != LodgingRequestActionType.Extension,
            Notes = notes,
            HotelId = existing.HotelId,
            ContractId = existing.ContractId,
            StaffRequestNumber = existing.StaffRequestNumber,
            // Rooms, never beds: a staff request's bed counts stay empty on its amendments.
            NumberOfRooms = dto.RoomsToCancel,
            StaffRoomsNeeded = 0,
            StaffAdaRoomsNeeded = 0,
            StaffConferenceRoomsNeeded = isStaff ? dto.ConferenceRoomsToCancel : 0,
            DisasterResponse = existing.DisasterResponse,
            Client = existing.Client,
        };

        // The draft the user edits before saving: nothing is added or changed.
        if (preview) return (newRequest.ToDto(), null);

        if (dto.Edits is { } edits)
        {
            var editedId = edits.RequestId.Trim();
            if (editedId.Length is 0 or > 50)
                throw new InvalidOperationException("Request ID is required and cannot exceed 50 characters.");
            if (await _db.LodgingRequests.AnyAsync(l => l.RequestId == editedId, cancellationToken))
                throw new InvalidOperationException("That Request ID is already in use. Edit it to a unique value.");
            if (string.IsNullOrWhiteSpace(edits.RequestorEmail))
                throw new InvalidOperationException("Requestor Email is required.");
            if (edits.NumberOfRooms < 0 || edits.StaffRoomsNeeded < 0 || edits.StaffAdaRoomsNeeded < 0
                || edits.StaffConferenceRoomsNeeded < 0 || edits.LengthOfStayDays < 0)
                throw new InvalidOperationException("Counts cannot be negative.");
            var lookupError = await LookupCodeValidation.ErrorAsync(_db, LookupCategory.LodgingRequestStatus, "Status", edits.Status, true, cancellationToken);
            if (lookupError is not null) throw new InvalidOperationException(lookupError);

            newRequest.RequestId = editedId;
            newRequest.RequestorName = string.IsNullOrWhiteSpace(edits.RequestorName) ? null : edits.RequestorName.Trim();
            newRequest.RequestorEmail = edits.RequestorEmail.Trim();
            newRequest.RequestDate = edits.RequestDate;
            newRequest.LengthOfStayDays = dto.ActionType == LodgingRequestActionType.Cancellation ? 0 : edits.LengthOfStayDays;
            newRequest.Status = edits.Status;
            newRequest.Notes = edits.Notes;
            newRequest.NumberOfRooms = edits.NumberOfRooms;
            newRequest.StaffConferenceRoomsNeeded = isStaff ? edits.StaffConferenceRoomsNeeded : 0;
            newRequest.StaffRequestNumber = isStaff ? edits.StaffRequestNumber : null;
        }

        _db.LodgingRequests.Add(newRequest);

        ContractDto? amendment = null;
        Contract? amendedContract = null;
        // An earlier amendment may have made a newer version of the contract; build on that one.
        var latest = existing.Contract is { } own
            ? await _db.Contracts.Include(c => c.AdditionalTaxes).Where(c => c.ContractId == own.ContractId)
                .OrderByDescending(c => c.Version).FirstAsync(cancellationToken)
            : null;
        if (latest is not null && latest.Id != existing.ContractId)
        {
            newRequest.ContractId = latest.Id;
            if (latest.Status != ContractStatus.Executed && dto.NewCheckOutDate is { } later && later > latest.EndDate)
                latest.EndDate = later;
        }
        if (latest is { Status: ContractStatus.Executed } contract)
        {
            var maxVersion = await _db.Contracts.Where(c => c.ContractId == contract.ContractId)
                .Select(c => (int?)c.Version).MaxAsync(cancellationToken);
            amendedContract = contract.CreateNextVersion((maxVersion ?? contract.Version) + 1);
            amendedContract.ChangeDescription = changeDescription;
            amendedContract.EndDate = dto.NewCheckOutDate is { } newCheckOut && newCheckOut > contract.EndDate ? newCheckOut : contract.EndDate;
            amendedContract.Status = ContractStatus.Draft;
            newRequest.Contract = amendedContract;
            _db.Contracts.Add(amendedContract);
        }

        await _db.SaveChangesAsync(cancellationToken);

        // Only report an amendment when a new Contract version was actually created. (Don't read it back from
        // newRequest.Contract: for a non-Executed contract EF's relationship fix-up points that at the existing
        // contract — via ContractId — which would be returned as if it were a new version.)
        if (amendedContract is not null)
        {
            amendedContract.LodgingRequests = [newRequest];
            amendment = amendedContract.ToDto();
        }

        _logger.LogInformation(
            "{ActionType} {NewRequestId} created from Lodging Request {ExistingRequestId}; contract amended: {Amended} ({ChangeDescription}).",
            dto.ActionType, newRequest.RequestId, existing.RequestId, amendedContract is not null, changeDescription);

        return (newRequest.ToDto(), amendment);
    }
}
