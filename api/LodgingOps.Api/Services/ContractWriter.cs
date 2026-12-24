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

/// <summary>Creating, editing and attaching Lodging Requests to Contracts, plus the rules and mapping every Contract write shares.</summary>
public class ContractWriter
{
    private const int MaxContractIdAttempts = 3;

    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly ILogger<ContractWriter> _logger;

    public ContractWriter(IApplicationDbContext db, ICurrentUserService currentUser, ILogger<ContractWriter>? logger = null)
    {
        _db = db;
        _currentUser = currentUser;
        _logger = logger ?? NullLogger<ContractWriter>.Instance;
    }

    public async Task<Outcome<ContractDto>> CreateAsync(UpsertContractDto dto, CancellationToken ct)
    {
        var validationError = Validate(dto) ?? await ValidateLookupsAsync(dto, ct) ?? await ValidateTaxesAsync(dto, ct);
        if (validationError is not null) return BadRequest(validationError);

        // The next Contract Id is the current maximum plus one. Two people saving at once can pick the same number; the unique
        // (ContractId, Version) index rejects the second, so try again with a fresh maximum instead of failing with a 500.
        Contract entity;
        for (var attempt = 1; ; attempt++)
        {
            var nextContractId = (await _db.Contracts.Select(c => (int?)c.ContractId).MaxAsync(ct) ?? 0) + 1;
            entity = Apply(new Contract { ContractId = nextContractId, Version = 0 }, dto, await PaymentLookupAsync(dto.PaymentMethod, ct));
            _db.Contracts.Add(entity);
            try
            {
                await _db.SaveChangesAsync(ct);
                break;
            }
            catch (DbUpdateException ex) when (attempt < MaxContractIdAttempts)
            {
                _logger.LogWarning(ex, "Contract Id {ContractId} was taken by another save; retrying (attempt {Attempt}).", nextContractId, attempt);
                _db.ChangeTracker.Clear(); // drops the failed Contract and its child rows so the retry starts clean
            }
        }

        entity.Hotel = await _db.Hotels.FindAsync([dto.HotelId], ct);
        entity.DisasterResponse = await _db.DisasterResponses.FindAsync([dto.DisasterResponseId], ct);
        await LoadTaxTypesAsync(entity, ct);
        return Outcome<ContractDto>.Created(entity.ToDto(_currentUser.IsAdmin));
    }

    public async Task<Outcome<ContractDto>> UpdateAsync(int id, UpsertContractDto dto, CancellationToken ct)
    {
        var validationError = Validate(dto) ?? await ValidateLookupsAsync(dto, ct) ?? await ValidateTaxesAsync(dto, ct);
        if (validationError is not null) return BadRequest(validationError);

        var entity = await _db.Contracts.WithEditGraph().Include(c => c.Amendments)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (entity is null) return NotFound();

        if (!ConcurrencyTokens.TryApply(_db, entity, dto.RowVersion)) return BadRequest("The row version is not valid.");

        Apply(entity, dto, await PaymentLookupAsync(dto.PaymentMethod, ct));
        // Requests on this Contract follow its Hotel.
        foreach (var attached in entity.LodgingRequests) attached.HotelId = entity.HotelId;
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(ConcurrencyTokens.ConflictMessage);
        }
        await LoadTaxTypesAsync(entity, ct);
        return entity.ToDto(_currentUser.IsAdmin);
    }

    /// <summary>
    /// Records both signed dates (the contract becomes Executed), or clears them when <paramref name="dates"/> is null
    /// (an Executed contract goes back to Draft).
    /// </summary>
    public async Task<Outcome<ContractDto>> SetSignedAsync(int id, ContractSignedDatesDto? dates, CancellationToken ct)
    {
        var entity = await _db.Contracts.WithEditGraph().Include(c => c.Amendments)
            .FirstOrDefaultAsync(c => c.Id == id && !c.IsHidden, ct);
        if (entity is null) return NotFound();

        if (dates is not null)
        {
            if (entity.Status == ContractStatus.Voided) return BadRequest("A voided contract cannot be marked signed.");
            var latest = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1); // the user's "today" can be ahead of UTC
            if (dates.HotelSignedDate > latest || dates.RedCrossSignedDate > latest) return BadRequest("A signed date cannot be in the future.");
            entity.Status = ContractStatus.Executed;
        }
        else if (entity.Status == ContractStatus.Executed)
        {
            entity.Status = ContractStatus.Draft;
        }
        entity.HotelSignedDate = dates?.HotelSignedDate;
        entity.RedCrossSignedDate = dates?.RedCrossSignedDate;
        await _db.SaveChangesAsync(ct);
        return entity.ToDto(_currentUser.IsAdmin);
    }

    /// <summary>
    /// Replaces the full set of Lodging Requests attached to this Contract.
    /// A Contract has exactly one Hotel but can cover many Lodging Requests,
    /// so this is managed here as a set operation rather than one at a time
    /// from each Lodging Request's own edit screen.
    /// </summary>
    public async Task<Outcome<ContractDto>> SetLodgingRequestsAsync(int id, SetContractLodgingRequestsDto dto, CancellationToken ct)
    {
        var contract = await _db.Contracts.WithEditGraph().Include(c => c.Amendments)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract is null) return NotFound();

        var requestedIds = dto.LodgingRequestIds.ToHashSet();

        // Only Lodging Requests in the same Disaster Response as the Contract are eligible. A request can already be on other
        // Contracts: it can be attached to this one as well.
        var eligibleRequests = await _db.LodgingRequests
            .Include(l => l.AdditionalContracts)
            .Where(l => l.DisasterResponseId == contract.DisasterResponseId
                && (l.ContractId == id || l.AdditionalContracts.Any(a => a.ContractId == id) || requestedIds.Contains(l.Id)))
            .ToListAsync(ct);

        var invalidIds = requestedIds.Except(eligibleRequests.Select(l => l.Id)).ToList();
        if (invalidIds.Count > 0)
            return BadRequest($"Lodging Request(s) {string.Join(", ", invalidIds)} not found in this Contract's Disaster Response.");

        // A staff contract holds staff Lodging Requests only (a staff request has no client); client requests belong on client contracts.
        if (contract.ReservationType == ReservationType.Staff)
        {
            var clientRequests = eligibleRequests.Where(l => requestedIds.Contains(l.Id) && l.ClientId != null).Select(l => l.RequestId).ToList();
            if (clientRequests.Count > 0)
                return BadRequest($"A staff Contract can only have staff Lodging Requests. Client request(s) not allowed: {string.Join(", ", clientRequests)}.");
        }

        foreach (var request in eligibleRequests)
        {
            var link = request.AdditionalContracts.FirstOrDefault(a => a.ContractId == id);
            if (requestedIds.Contains(request.Id))
            {
                // A newly attached request is in progress; a Completed or Cancelled one keeps its status.
                var alreadyHere = request.ContractId == id || link is not null;
                if (!alreadyHere && request.Status is not (LodgingRequestStatus.Completed or LodgingRequestStatus.Cancelled))
                    request.Status = LodgingRequestStatus.InProgress;

                if (request.ContractId is null)
                {
                    // The first Contract a request is attached to is its primary one: it sets the request's Hotel and holds its assigned rooms.
                    request.ContractId = id;
                    request.HotelId = contract.HotelId;
                }
                else if (request.ContractId != id && link is null)
                {
                    _db.ContractLodgingRequests.Add(new ContractLodgingRequest { ContractId = id, LodgingRequestId = request.Id });
                }
            }
            else if (request.ContractId == id)
            {
                // Detaching the primary Contract hands the request to the earliest other Contract it is still on, if any.
                var next = request.AdditionalContracts.OrderBy(a => a.Id).FirstOrDefault();
                if (next is null)
                {
                    request.ContractId = null;
                    request.HotelId = null;
                    request.NumberSingleRoomsAssigned = 0;
                    request.NumberDoubleRoomsAssigned = 0;
                    request.NumberAdaRoomsAssigned = 0;
                    request.NumberConferenceRoomsAssigned = 0;
                }
                else
                {
                    var nextContract = await _db.Contracts.AsNoTracking().FirstAsync(c => c.Id == next.ContractId, ct);
                    request.ContractId = next.ContractId;
                    request.HotelId = nextContract.HotelId;
                    request.NumberSingleRoomsAssigned = next.NumberSingleRoomsAssigned;
                    request.NumberDoubleRoomsAssigned = next.NumberDoubleRoomsAssigned;
                    request.NumberAdaRoomsAssigned = next.NumberAdaRoomsAssigned;
                    request.NumberConferenceRoomsAssigned = next.NumberConferenceRoomsAssigned;
                    _db.ContractLodgingRequests.Remove(next);
                }
            }
            else if (link is not null)
            {
                // Detaching a request that is only additionally attached just removes that link.
                _db.ContractLodgingRequests.Remove(link);
            }
        }

        await _db.SaveChangesAsync(ct);

        // Refresh the contract's request navigations for an accurate count in the response.
        contract.LodgingRequests = await _db.LodgingRequests.Where(l => l.ContractId == id).ToListAsync(ct);
        contract.AdditionalLodgingRequests = await _db.ContractLodgingRequests.Include(a => a.LodgingRequest).Where(a => a.ContractId == id).ToListAsync(ct);
        return contract.ToDto(_currentUser.IsAdmin);
    }

    /// <summary>Checks the per-room daily taxes and additional taxes: none negative, and each tax type a real TaxType lookup row.</summary>
    internal async Task<string?> ValidateLookupsAsync(UpsertContractDto dto, CancellationToken ct) =>
        await LookupCodeValidation.ErrorAsync(_db, LookupCategory.ReservationType, "Reservation Type", dto.ReservationType, true, ct)
        ?? await LookupCodeValidation.ErrorAsync(_db, LookupCategory.CancellationPolicy, "Cancellation Policy", dto.CancellationPolicy, true, ct)
        ?? await LookupCodeValidation.ErrorAsync(_db, LookupCategory.PaymentMethod, "Payment Method", dto.PaymentMethod, true, ct);

    internal async Task<string?> ValidateTaxesAsync(UpsertContractDto dto, CancellationToken ct)
    {
        foreach (var tax in new[] { dto.SingleRoomDailyTax, dto.DoubleRoomDailyTax, dto.AdaRoomDailyTax, dto.ConferenceRoomDailyTax })
            if (tax < 0) return "A room's daily tax cannot be negative.";
        if (dto.AdditionalTaxes is not { Count: > 0 }) return null;
        if (dto.AdditionalTaxes.Any(t => t.Amount < 0)) return "A tax amount cannot be negative.";

        var ids = dto.AdditionalTaxes.Select(t => t.TaxTypeId).Distinct().ToList();
        var valid = await _db.LookupValues.Where(l => l.Category == LookupCategory.TaxType && ids.Contains(l.Id)).CountAsync(ct);
        return valid == ids.Count ? null : "Choose a valid tax type for each additional tax.";
    }

    /// <summary>Makes the saved per-room taxes and additional taxes match what was sent (null additional taxes = leave them alone).</summary>
    private static void SyncTaxes(Contract entity, UpsertContractDto dto)
    {
        entity.SingleRoomDailyTax = dto.SingleRoomDailyTax;
        entity.DoubleRoomDailyTax = dto.DoubleRoomDailyTax;
        entity.AdaRoomDailyTax = dto.AdaRoomDailyTax;
        entity.ConferenceRoomDailyTax = dto.ConferenceRoomDailyTax;
        if (dto.AdditionalTaxes is not null)
        {
            entity.AdditionalTaxes.Clear();
            foreach (var tax in dto.AdditionalTaxes) entity.AdditionalTaxes.Add(new ContractTax { TaxTypeId = tax.TaxTypeId, Amount = tax.Amount });
        }
    }

    /// <summary>Fills in each additional tax's type (for its name in the response) after a save.</summary>
    private async Task LoadTaxTypesAsync(Contract entity, CancellationToken ct)
    {
        foreach (var tax in entity.AdditionalTaxes) tax.TaxType = await _db.LookupValues.FindAsync([tax.TaxTypeId], ct);
    }

    private static readonly UpsertContractValidator Validator = new();

    internal static string? Validate(UpsertContractDto dto) =>
        Validator.Validate(dto) is { IsValid: false } result ? result.Errors[0].ErrorMessage : null;

    private static string? TrimToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>The payment method's lookup row (hidden ones too), which says what it asks for.</summary>
    internal Task<LookupValue?> PaymentLookupAsync(string code, CancellationToken ct) =>
        _db.LookupValues.AsNoTracking().FirstOrDefaultAsync(l => l.Category == LookupCategory.PaymentMethod && l.Code == code, ct);

    internal static Contract Apply(Contract entity, UpsertContractDto dto, LookupValue? payment)
    {
        entity.DisasterResponseId = dto.DisasterResponseId;
        entity.HotelId = dto.HotelId;
        entity.ReservationType = dto.ReservationType;
        entity.StartDate = dto.StartDate;
        entity.EndDate = dto.EndDate;
        entity.SingleRoomCount = dto.SingleRoomCount;
        entity.DoubleRoomCount = dto.DoubleRoomCount;
        entity.AdaRoomCount = dto.AdaRoomCount;
        entity.ConferenceRoomCount = dto.ConferenceRoomCount;
        entity.SingleRoomRate = dto.SingleRoomRate;
        entity.DoubleRoomRate = dto.DoubleRoomRate;
        entity.AdaRoomRate = dto.AdaRoomRate;
        entity.ConferenceRoomRate = dto.ConferenceRoomRate;
        entity.CancellationPolicy = dto.CancellationPolicy;
        entity.PaymentMethod = dto.PaymentMethod;
        // Each detail is kept only while the payment method asks for it, so changing the method clears the rest.
        entity.CardLastFour = payment?.IsCard == true ? dto.CardLastFour : null;
        entity.CardFundedAmount = payment?.IsCard == true ? dto.CardFundedAmount : null;
        entity.DirectBillPoNumber = payment?.RequiresDescription == true ? TrimToNull(dto.DirectBillPoNumber) : null;
        entity.ConfirmationNumber = TrimToNull(dto.ConfirmationNumber);
        entity.DailyPetFee = dto.DailyPetFee;
        entity.OneTimePetFee = dto.OneTimePetFee;
        entity.DailyParkingFee = dto.DailyParkingFee;
        entity.ArePetsAllowed = dto.ArePetsAllowed;
        entity.DailyTaxRate = dto.DailyTaxRate;
        entity.DonatedRoomsCount = dto.DonatedRoomsCount;
        entity.RedCrossResponsibleForIncidentals = dto.RedCrossResponsibleForIncidentals;
        entity.Notes = dto.Notes;
        SyncTaxes(entity, dto);
        return entity;
    }
}
