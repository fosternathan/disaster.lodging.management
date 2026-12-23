using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Application.Validation;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using static LodgingOps.Api.Services.Outcomes;

namespace LodgingOps.Api.Services;

/// <summary>The Reservation Report for one Contract version, and emailing its PDF.</summary>
public class ReservationReportService
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IEmailSender? _emailSender;
    private readonly ILogger<ReservationReportService> _logger;

    // The email sender and logger are optional so unit tests can build the service without them; DI always supplies them.
    public ReservationReportService(IApplicationDbContext db, ICurrentUserService currentUser, IEmailSender? emailSender = null,
        ILogger<ReservationReportService>? logger = null)
    {
        _db = db;
        _currentUser = currentUser;
        _emailSender = emailSender;
        _logger = logger ?? NullLogger<ReservationReportService>.Instance;
    }

    public async Task<ReservationReportDto?> BuildAsync(int id, CancellationToken ct)
    {
        var contract = await _db.Contracts.WithTaxes().Include(c => c.Hotel).Include(c => c.DisasterResponse).Include(c => c.LodgingRequests)
            .Include(c => c.AdditionalLodgingRequests).ThenInclude(a => a.LodgingRequest)
            .AsSplitQuery().AsNoTracking().FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract is null || contract.Hotel is null || contract.DisasterResponse is null) return null;

        // Only the contract that was passed in: a contract has exactly one hotel, so the report has one line.
        // Other contracts on the same Disaster Response (for example a hotel move) get their own report.
        var hotel = contract.Hotel;
        var line = new ReservationReportHotelDto(
            hotel.Id, hotel.Name, hotel.AddressLine1, hotel.AddressLine2, hotel.City, hotel.StateCode, hotel.ZipCode,
            contract.SingleRoomCount, contract.DoubleRoomCount, contract.AdaRoomCount, contract.ConferenceRoomCount,
            contract.StartDate, contract.EndDate,
            contract.SingleRoomRate, contract.DoubleRoomRate, contract.AdaRoomRate, contract.ConferenceRoomRate,
            contract.CancellationPolicy, contract.ConfirmationNumber);

        // Staff requests carry a VCN (StaffRequestNumber); the report shows it with the request id, after a colon ("<RequestId>:<VCN>").
        var requestIds = contract.AllLodgingRequests
            .Select(l => string.IsNullOrWhiteSpace(l.StaffRequestNumber) ? l.RequestId : $"{l.RequestId}:{l.StaffRequestNumber.Trim()}")
            .Distinct().Order(StringComparer.OrdinalIgnoreCase).ToList();

        return new ReservationReportDto(
            contract.Id, contract.ContractId, contract.Version,
            contract.DisasterResponseId, contract.DisasterResponse.DroNumber, contract.DisasterResponse.Name,
            contract.StartDate, contract.EndDate, contract.EndDate.DayNumber - contract.StartDate.DayNumber,
            requestIds, [line],
            new ReservationReportTotalsDto(line.Singles, line.Doubles, line.Adas, line.Confs));
    }

    /// <summary>
    /// Emails the Reservation Report PDF (generated in the browser) to the "DRResEmailTo" setting,
    /// from the "EmailFrom" mailbox, then completes the Contract's fulfilled Lodging Requests
    /// (<see cref="ReservationFulfilment"/>). Same behavior as the canvas app's Email button.
    /// </summary>
    public async Task<Outcome<bool>> EmailAsync(int id, IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0) return BadRequest("No report was provided.");
        if (file.Length > ContractDocumentService.MaxDocumentSizeBytes) return BadRequest("File exceeds the 20 MB limit.");

        var report = await BuildAsync(id, ct);
        if (report is null) return NotFound();

        var settings = await _db.AppSettings.AsNoTracking()
            .Where(s => s.Key == AppSettingKeys.DrResEmailTo || s.Key == AppSettingKeys.EmailFrom)
            .ToDictionaryAsync(s => s.Key, s => s.Value, ct);
        var recipients = (settings.GetValueOrDefault(AppSettingKeys.DrResEmailTo) ?? string.Empty)
            .Split([';', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (recipients.Length == 0) return BadRequest("Send to for DR Emails has not been set.");

        var from = settings.GetValueOrDefault(AppSettingKeys.EmailFrom)?.Trim();
        if (string.IsNullOrEmpty(from)) return BadRequest("The Email From mailbox has not been set.");
        if (_emailSender is null) return Unavailable("Email is not available.");

        await using var stream = file.OpenReadStream();
        using var buffer = new MemoryStream();
        await stream.CopyToAsync(buffer, ct);

        try
        {
            await _emailSender.SendAsync(
                from,
                recipients,
                $"Lodging Reservation Report for DR - {report.DroNumber}",
                $"Attached is the Reservation Report for DR - {report.DroNumber} {report.DisasterResponseName}",
                $"Reservation_{report.DroNumber}.pdf",
                "application/pdf",
                buffer.ToArray(),
                ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Unable to email the Reservation Report for contract {ContractPk}.", id);
            return BadGateway("Unable to send email report.");
        }

        // The email has gone, so finish recording it even if the caller disconnects.
        var contract = await _db.Contracts.FirstAsync(c => c.Id == id, CancellationToken.None);
        var requests = await _db.LodgingRequests.Where(l => l.ContractId == id && !l.IsHidden).ToListAsync(CancellationToken.None);
        if (ReservationFulfilment.Complete(contract, requests).Count > 0) await _db.SaveChangesAsync(CancellationToken.None);

        _logger.LogInformation("Reservation Report for contract {ContractPk} emailed to {RecipientCount} recipient(s) by {User}.",
            id, recipients.Length, _currentUser.UserName);
        return true;
    }
}
