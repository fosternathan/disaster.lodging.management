using System.Text.RegularExpressions;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Import;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Turns a staff lodging request email into a request, an extension or a cancellation, and records what happened to every
/// email in the Import Log. Replaces the "Staff Lodging Request Import" Power Automate flow.
/// </summary>
public sealed class StaffRequestEmailHandler : IInboundEmailHandler
{
    /// <summary>The per-DR feature flag shown as "Import Lodging Requests" on the Disaster Responses grid.</summary>
    public const string ImportFlagKey = "NcsFormImport";

    private readonly IApplicationDbContext _db;
    private readonly ILodgingRequestService _requests;

    public StaffRequestEmailHandler(IApplicationDbContext db, ILodgingRequestService requests)
    {
        _db = db;
        _requests = requests;
    }

    /// <summary>
    /// Always returns true once the email has been dealt with, including when it was rejected, so it is marked read and not
    /// retried. Unexpected failures (such as the database being unavailable) throw instead, leaving the email unread.
    /// </summary>
    public async Task<bool> HandleAsync(InboundEmail email, CancellationToken ct)
    {
        // Already processed (for example the mailbox flag could not be set last time).
        if (await _db.ImportLog.AnyAsync(l => l.MessageId == email.MessageId, ct)) return true;

        if (!StaffRequestSubject.TryParse(email.Subject, out var subject))
            return await LogAsync(email, ImportOutcome.Ignored, "The subject is not a staff lodging request (expected \"<DR>-<year> Request|Modification|Cancellation <number> - <last name>\").", null, null, ct);

        var drLabel = $"{subject!.DrNumber}-{subject.FiscalYear}";
        var dr = await _db.DisasterResponses.Include(d => d.FeatureFlags)
            .FirstOrDefaultAsync(d => d.DrNumber == subject.DrNumber && d.FiscalYear == subject.FiscalYear, ct);
        if (dr is null)
            return await LogAsync(email, ImportOutcome.DrNotFound, $"No Disaster Response matches {drLabel}.", null, null, ct);

        var isOpen = dr.Status == DisasterResponseStatus.Open;
        var importEnabled = dr.FeatureFlags.Any(f => f.FeatureKey == ImportFlagKey && f.IsEnabled);
        if (!isOpen || !importEnabled)
        {
            var problems = new List<string>();
            if (!isOpen) problems.Add("it is not Open");
            if (!importEnabled) problems.Add("Import Lodging Requests is not enabled for it");
            var outcome = !isOpen ? ImportOutcome.DrNotOpen : ImportOutcome.ImportNotEnabled;
            return await LogAsync(email, outcome, $"Disaster Response {drLabel} ({dr.Name}) was found but {string.Join(" and ", problems)}.", dr.Id, null, ct);
        }

        // The email is from outside; a body built to make the parser run forever is rejected (and logged) instead of being
        // retried on every poll as an unread message.
        StaffRequestEmailBody body;
        try
        {
            body = StaffRequestEmailBody.Parse(email.HtmlBody, email.TextBody);
        }
        catch (RegexMatchTimeoutException)
        {
            return await LogAsync(email, ImportOutcome.Rejected, "The email body could not be read: it is too complex to parse.", dr.Id, null, ct);
        }
        var number = body.RequestNumber ?? subject.RequestNumber;
        if (!string.Equals(number, subject.RequestNumber, StringComparison.OrdinalIgnoreCase))
            return await LogAsync(email, ImportOutcome.Rejected, $"The subject says request {subject.RequestNumber} but the email body says {number}.", dr.Id, null, ct);

        return subject.Type switch
        {
            StaffRequestEmailType.Request => await ImportRequestAsync(email, dr, number, body, ct),
            StaffRequestEmailType.Modification => await ImportChangeAsync(email, dr, number, body, LodgingRequestActionType.Extension, ct),
            _ => await ImportChangeAsync(email, dr, number, body, LodgingRequestActionType.Cancellation, ct),
        };
    }

    private async Task<bool> ImportRequestAsync(InboundEmail email, DisasterResponse dr, string number, StaffRequestEmailBody body, CancellationToken ct)
    {
        var existing = await _db.LodgingRequests
            .Where(l => l.DisasterResponseId == dr.Id && l.StaffRequestNumber == number && l.ActionType == LodgingRequestActionType.New)
            .Select(l => l.RequestId).FirstOrDefaultAsync(ct);
        if (existing is not null)
            return await LogAsync(email, ImportOutcome.Duplicate, $"Request {number} was already imported as {existing}.", dr.Id, existing, ct);

        // Standard beds are stored as staff rooms and ADA beds as staff ADA rooms.
        var totalRooms = body.BedsRequested + body.AdaBedsRequested;
        if (totalRooms == 0)
            return await LogAsync(email, ImportOutcome.Rejected, $"Request {number} asks for no beds (Beds Requested and ADA Beds Requested are both blank or zero).", dr.Id, null, ct);

        var stay = body.StartDate is { } start && body.EndDate is { } end ? Math.Max(1, end.DayNumber - start.DayNumber) : 1;
        var dto = new CreateLodgingRequestDto(
            DisasterResponseId: dr.Id,
            ClientId: null,
            RequestorName: body.RequestedByName is { Length: > 255 } longName ? longName[..255] : body.RequestedByName,
            RequestorEmail: body.RequestedByEmail ?? email.FromAddress,
            // The effective date is when the stay starts; an email without a readable Start Date gets the day it arrived.
            RequestDate: body.StartDate ?? DateOnly.FromDateTime(email.ReceivedUtc.UtcDateTime),
            Notes: body.ToNotes(StaffRequestEmailType.Request),
            HotelId: null,
            NumberOfPeople: 0,
            NeedsAdaRoom: body.AdaBedsRequested > 0,
            LengthOfStayDays: stay,
            StaffRequestNumber: number,
            StaffRoomsNeeded: body.BedsRequested,
            StaffAdaRoomsNeeded: body.AdaBedsRequested,
            NumberOfRooms: 0); // Beds do not set Nbr. Rooms; it is entered separately.

        try
        {
            var created = await _requests.CreateAsync(dto, ct);
            return await LogAsync(email, ImportOutcome.Imported, $"Created request {created.RequestId} for {number} ({body.BedsRequested} staff, {body.AdaBedsRequested} ADA rooms).", dr.Id, created.RequestId, ct);
        }
        catch (InvalidOperationException ex)
        {
            return await LogAsync(email, ImportOutcome.Rejected, ex.Message, dr.Id, null, ct);
        }
    }

    private async Task<bool> ImportChangeAsync(InboundEmail email, DisasterResponse dr, string number, StaffRequestEmailBody body, string action, CancellationToken ct)
    {
        var kind = action == LodgingRequestActionType.Extension ? "Modification" : "Cancellation";

        if (body.OriginalRequestNumber is null)
            return await LogAsync(email, ImportOutcome.Rejected, $"{kind} {number} has no Original Lodging Request Number.", dr.Id, null, ct);

        // Amendments share the original's staff request number, so the oldest row is the original request.
        var original = await _db.LodgingRequests
            .Where(l => l.DisasterResponseId == dr.Id && l.StaffRequestNumber == body.OriginalRequestNumber)
            .OrderBy(l => l.Id).FirstOrDefaultAsync(ct);
        if (original is null)
            return await LogAsync(email, ImportOutcome.OriginalNotFound, $"{kind} {number} refers to request {body.OriginalRequestNumber}, which was not found in Disaster Response {dr.DroNumber}.", dr.Id, null, ct);

        if (body.RoomTableMalformed)
            return await LogAsync(email, ImportOutcome.Rejected, $"{kind} {number}: the rooms table could not be read (each room needs an original date and a new date).", dr.Id, null, ct);
        if (body.RoomChanges.Count == 0)
            return await LogAsync(email, ImportOutcome.Rejected, $"{kind} {number} lists no rooms.", dr.Id, null, ct);

        CreateCancellationOrExtensionDto dto;
        if (action == LodgingRequestActionType.Extension)
        {
            // A modification is an extension, so at least one room must end later than it did.
            var newEnd = body.RoomChanges.Max(r => r.NewDate);
            if (!body.RoomChanges.Any(r => r.NewDate > r.OriginalEndDate))
                return await LogAsync(email, ImportOutcome.Rejected, $"Modification {number} does not extend any room (no new end date is later than the original), so it needs to be handled manually.", dr.Id, null, ct);

            dto = new CreateCancellationOrExtensionDto(original.Id, action, null, newEnd, 0, 0, body.ToNotes(StaffRequestEmailType.Modification));
        }
        else
        {
            dto = new CreateCancellationOrExtensionDto(original.Id, action, null, null, body.RoomChanges.Count, 0,
                body.ToNotes(StaffRequestEmailType.Cancellation), body.RoomChanges.Min(r => r.NewDate));
        }

        try
        {
            var (created, _) = await _requests.CreateCancellationOrExtensionAsync(dto, ct);
            return await LogAsync(email, ImportOutcome.Imported, $"Created {kind.ToLowerInvariant()} request {created.RequestId} for {number} (original {body.OriginalRequestNumber}, {body.RoomChanges.Count} room(s)).", dr.Id, created.RequestId, ct);
        }
        catch (InvalidOperationException ex)
        {
            return await LogAsync(email, ImportOutcome.Rejected, $"{kind} {number}: {ex.Message}", dr.Id, null, ct);
        }
    }

    private async Task<bool> LogAsync(InboundEmail email, ImportOutcome outcome, string message, int? disasterResponseId, string? requestId, CancellationToken ct)
    {
        _db.ImportLog.Add(new ImportLogEntry
        {
            MessageId = Truncate(email.MessageId, 450),
            Subject = Truncate(email.Subject, 500),
            FromAddress = Truncate(email.FromAddress, 320),
            ReceivedAtUtc = email.ReceivedUtc.UtcDateTime,
            ProcessedAtUtc = DateTime.UtcNow,
            Outcome = outcome,
            Message = Truncate(message, 2000),
            DisasterResponseId = disasterResponseId,
            RequestId = requestId,
        });
        await _db.SaveChangesAsync(ct);
        return true;
    }

    private static string Truncate(string value, int max) => value.Length <= max ? value : value[..max];
}
