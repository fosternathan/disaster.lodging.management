using LodgingOps.Api.Auth;
using LodgingOps.Api.Services;
using Microsoft.AspNetCore.Authorization;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>
/// The Contracts endpoints. The rules live in services: <see cref="ContractWriter"/> (create, edit, attach requests),
/// <see cref="ContractAmendmentService"/>, <see cref="ContractDocumentService"/> and <see cref="ReservationReportService"/>.
/// </summary>
[ApiController]
[Route("api/contracts")]
public class ContractsController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly ContractWriter _writer;
    private readonly ContractAmendmentService _amendments;
    private readonly ContractDocumentService _documents;
    private readonly ReservationReportService _reports;

    public ContractsController(IApplicationDbContext db, ICurrentUserService currentUser, ContractWriter writer, ContractAmendmentService amendments,
        ContractDocumentService documents, ReservationReportService reports)
    {
        _db = db;
        _currentUser = currentUser;
        _writer = writer;
        _amendments = amendments;
        _documents = documents;
        _reports = reports;
    }

    [HttpGet]
    [ETag]
    public async Task<ActionResult<List<ContractDto>>> GetAll([FromQuery] int? disasterResponseId, CancellationToken ct)
    {
        var query = _db.Contracts.Where(c => !c.IsHidden).WithDetails().AsSplitQuery().AsNoTracking();
        if (disasterResponseId is int droId) query = query.Where(c => c.DisasterResponseId == droId);

        var items = await query.OrderByDescending(c => c.StartDate).ToListAsync(ct);
        return items.Select(c => c.ToDto(_currentUser.IsAdmin)).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<ContractDto>> GetById(int id, CancellationToken ct)
    {
        var item = await _db.Contracts.Where(c => !c.IsHidden).WithDetails()
            .AsSplitQuery().AsNoTracking().FirstOrDefaultAsync(c => c.Id == id, ct);
        return item is null ? NotFound() : item.ToDto(_currentUser.IsAdmin);
    }

    /// <summary>The data behind the Reservation Report for one Contract version (ported from the canvas app's report).</summary>
    [HttpGet("{id:int}/reservation-report")]
    public async Task<ActionResult<ReservationReportDto>> GetReservationReport(int id, CancellationToken ct)
    {
        var report = await _reports.BuildAsync(id, ct);
        return report is null ? NotFound() : report;
    }

    /// <summary>
    /// Emails the Reservation Report PDF (generated in the browser) to the "DRResEmailTo" setting,
    /// from the "EmailFrom" mailbox, then completes the Contract's fulfilled Lodging Requests
    /// (<see cref="ReservationFulfilment"/>). Same behavior as the canvas app's Email button.
    /// </summary>
    [HttpPost("{id:int}/reservation-report/email")]
    [EnableRateLimiting(LodgingOps.Api.Auth.RateLimiting.Heavy)]
    [RequestSizeLimit(ContractDocumentService.MaxDocumentSizeBytes)]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<IActionResult> EmailReservationReport(int id, IFormFile file, CancellationToken ct)
    {
        var outcome = await _reports.EmailAsync(id, file, ct);
        return outcome.ToFailureResult() ?? NoContent();
    }

    [HttpGet("{contractId:int}/amendments/request-id-preview")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<AmendmentRequestIdPreviewDto>> PreviewAmendmentRequestId(
        int contractId,
        [FromQuery] int? lodgingRequestId,
        [FromQuery] string actionType,
        CancellationToken ct)
    {
        var outcome = await _amendments.PreviewRequestIdAsync(contractId, lodgingRequestId, actionType, ct);
        return outcome.ToActionResult();
    }

    [HttpPost]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDto>> Create(UpsertContractDto dto, CancellationToken ct)
    {
        var outcome = await _writer.CreateAsync(dto, ct);
        return outcome.ToFailureResult() ?? CreatedAtAction(nameof(GetById), new { id = outcome.Value!.Id }, outcome.Value);
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDto>> Update(int id, UpsertContractDto dto, CancellationToken ct)
    {
        var outcome = await _writer.UpdateAsync(id, dto, ct);
        return outcome.ToActionResult();
    }

    /// <summary>
    /// Replaces the full set of Lodging Requests attached to this Contract.
    /// A Contract has exactly one Hotel but can cover many Lodging Requests,
    /// so this is managed here as a set operation rather than one at a time
    /// from each Lodging Request's own edit screen.
    /// </summary>
    [HttpPut("{id:int}/lodging-requests")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDto>> SetLodgingRequests(int id, SetContractLodgingRequestsDto dto, CancellationToken ct)
    {
        var outcome = await _writer.SetLodgingRequestsAsync(id, dto, ct);
        return outcome.ToActionResult();
    }

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var entity = await _db.Contracts.FindAsync([id], ct);
        if (entity is null || entity.IsHidden) return NotFound();

        // Deleting hides the contract: an admin can view and restore it from Deleted Items.
        entity.IsHidden = true;
        entity.HiddenAtUtc = DateTime.UtcNow;
        entity.HiddenBy = _currentUser.UserName;
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }

    /// <summary>The new version an amendment would create, for editing before it is saved. Nothing is written.</summary>
    [HttpPost("{contractId:int}/amendments/preview")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDto>> PreviewAmendment(int contractId, CreateContractAmendmentDto dto, CancellationToken ct)
    {
        var outcome = await _amendments.AmendAsync(contractId, dto, preview: true, ct);
        return outcome.ToActionResult();
    }

    [HttpPost("{contractId:int}/amendments")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDto>> CreateAmendment(int contractId, CreateContractAmendmentDto dto, CancellationToken ct)
    {
        var outcome = await _amendments.AmendAsync(contractId, dto, preview: false, ct);
        return outcome.ToFailureResult() ?? CreatedAtAction(nameof(GetById), new { id = outcome.Value!.Id }, outcome.Value);
    }

    [HttpPut("{contractId:int}/amendments/{amendmentId:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractAmendmentDto>> UpdateAmendment(int contractId, int amendmentId, UpdateContractAmendmentDto dto, CancellationToken ct)
    {
        var outcome = await _amendments.UpdateAsync(contractId, amendmentId, dto, ct);
        return outcome.ToActionResult();
    }

    // Removes the amendment record only — it does not revert the room-count
    // change its triggering Lodging Request already applied to the Contract,
    // the same way deleting a Contract doesn't undo anything beyond itself.
    [HttpDelete("{contractId:int}/amendments/{amendmentId:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<IActionResult> DeleteAmendment(int contractId, int amendmentId, CancellationToken ct)
    {
        var outcome = await _amendments.DeleteAsync(contractId, amendmentId, ct);
        return outcome.ToFailureResult() ?? NoContent();
    }

    [HttpPost("{contractId:int}/documents")]
    [EnableRateLimiting(LodgingOps.Api.Auth.RateLimiting.Heavy)]
    [RequestSizeLimit(ContractDocumentService.MaxDocumentSizeBytes)]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDocumentDto>> UploadDocument(int contractId, IFormFile file, CancellationToken ct, [FromForm] bool adminOnly = false, [FromForm] string? category = null)
    {
        var outcome = await _documents.UploadAsync(contractId, file, adminOnly, ct, category);
        return outcome.ToActionResult();
    }

    [HttpGet("{contractId:int}/documents/{documentId:int}/download")]
    public async Task<IActionResult> DownloadDocument(int contractId, int documentId, CancellationToken ct)
    {
        var outcome = await _documents.OpenAsync(contractId, documentId, ct);
        return outcome.ToFailureResult() ?? File(outcome.Value!.Content, outcome.Value.ContentType, outcome.Value.FileName);
    }

    [HttpDelete("{contractId:int}/documents/{documentId:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<IActionResult> DeleteDocument(int contractId, int documentId, CancellationToken ct)
    {
        var outcome = await _documents.DeleteAsync(contractId, documentId, ct);
        return outcome.ToFailureResult() ?? NoContent();
    }

    [HttpPut("{contractId:int}/documents/{documentId:int}/admin-only")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<ContractDocumentDto>> SetDocumentAdminOnly(int contractId, int documentId, SetAdminOnlyDto dto, CancellationToken ct)
    {
        var outcome = await _documents.SetAdminOnlyAsync(contractId, documentId, dto.AdminOnly, ct);
        return outcome.ToActionResult();
    }

    [HttpPut("{contractId:int}/links/{linkId:int}/admin-only")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<ContractLinkDto>> SetLinkAdminOnly(int contractId, int linkId, SetAdminOnlyDto dto, CancellationToken ct)
    {
        var entity = await _db.ContractLinks.FirstOrDefaultAsync(l => l.Id == linkId && l.ContractId == contractId, ct);
        if (entity is null) return NotFound();

        entity.AdminOnly = dto.AdminOnly;
        await _db.SaveChangesAsync(ct);
        return entity.ToDto();
    }

    /// <summary>Records that the hotel and the Red Cross have signed; the contract becomes Executed.</summary>
    [HttpPut("{id:int}/signed-dates")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDto>> MarkSigned(int id, ContractSignedDatesDto dto, CancellationToken ct)
    {
        var outcome = await _writer.SetSignedAsync(id, dto, ct);
        return outcome.ToActionResult();
    }

    /// <summary>Clears both signed dates; an Executed contract goes back to Draft.</summary>
    [HttpDelete("{id:int}/signed-dates")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDto>> MarkNotSigned(int id, CancellationToken ct)
    {
        var outcome = await _writer.SetSignedAsync(id, null, ct);
        return outcome.ToActionResult();
    }

    [HttpPost("{contractId:int}/duplicate")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractDto>> Duplicate(int contractId, DuplicateContractDto dto, CancellationToken ct)
    {
        var outcome = await _amendments.DuplicateAsync(contractId, dto.StartDate, ct);
        return outcome.ToFailureResult() ?? CreatedAtAction(nameof(GetById), new { id = outcome.Value!.Id }, outcome.Value);
    }

    [HttpPost("{contractId:int}/links")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<ActionResult<ContractLinkDto>> CreateLink(int contractId, CreateContractLinkDto dto, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dto.Name)) return BadRequest("Name is required.");
        if (dto.AdminOnly && !_currentUser.IsAdmin) return StatusCode(StatusCodes.Status403Forbidden);
        if (!Uri.TryCreate(dto.Url, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            return BadRequest("Url must be a valid absolute http(s) URL.");

        var contractExists = await _db.Contracts.AnyAsync(c => c.Id == contractId, ct);
        if (!contractExists) return NotFound();

        var entity = new ContractLink { ContractId = contractId, Name = dto.Name, Url = dto.Url, AdminOnly = dto.AdminOnly };
        _db.ContractLinks.Add(entity);
        await _db.SaveChangesAsync(ct);
        return entity.ToDto();
    }

    [HttpDelete("{contractId:int}/links/{linkId:int}")]
    [Authorize(Policy = Policies.CanEdit)]
    public async Task<IActionResult> DeleteLink(int contractId, int linkId, CancellationToken ct)
    {
        var entity = await _db.ContractLinks.FirstOrDefaultAsync(l => l.Id == linkId && l.ContractId == contractId && (_currentUser.IsAdmin || !l.AdminOnly), ct);
        if (entity is null) return NotFound();

        _db.ContractLinks.Remove(entity);
        await _db.SaveChangesAsync(ct);
        return NoContent();
    }
}
