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

/// <summary>
/// The e-signature side of a Contract: create or remove its document in the signing tool (PandaDoc or DocuSign) and keep the status shown in
/// the grid up to date. Split from <see cref="ContractsController"/> so contract records and the signing integration change independently.
/// </summary>
[ApiController]
[Route("api/contracts")]
public class ContractSigningController : ControllerBase
{
    private readonly IApplicationDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly ILogger<ContractSigningController> _logger;
    private readonly IDocumentSigningProviders? _signing;
    private readonly IDocumentSigningSettings? _signingSettings;

    // The signing services are nullable only so the endpoints can answer 503 when document signing is unavailable.
    public ContractSigningController(IApplicationDbContext db, ICurrentUserService currentUser, ILogger<ContractSigningController> logger,
        IDocumentSigningProviders? signing, IDocumentSigningSettings? signingSettings)
    {
        _db = db;
        _currentUser = currentUser;
        _logger = logger;
        _signing = signing;
        _signingSettings = signingSettings;
    }

    /// <summary>
    /// Admin-only. Creates this contract's document in the chosen signing tool from a template, filled with the contract's
    /// values and addressed to the hotel contact, records the document id, and adds an admin-only link on the contract that
    /// opens the document in the tool. A failure is recorded on the contract (Status Error + ErrorMessage), not swallowed.
    /// </summary>
    [HttpPost("{id:int}/signing-document")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<SigningDocumentDto>> CreateSigningDocument(int id, CreateSigningDocumentDto? dto, CancellationToken ct)
    {
        var contract = await _db.Contracts.WithTaxes().Include(c => c.Hotel).Include(c => c.DisasterResponse).Include(c => c.LodgingRequests)
            .FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract is null) return NotFound();
        if (contract.Status is not (ContractStatus.Draft or ContractStatus.Error))
            return Conflict("Only a Draft contract can have a signing document created.");
        if (contract.Status == ContractStatus.Draft && !string.IsNullOrEmpty(contract.EnvelopeId))
            return Conflict("This contract already has a signing document.");
        if (contract.Hotel is null)
            return Conflict("This contract has no hotel assigned, so a signing document can't be generated.");
        if (contract.LodgingRequests.Count == 0)
            return Conflict("This contract has no lodging request assigned, so a signing document can't be generated.");
        if (_signing is null || _signingSettings is null)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, "Document signing is not available.");

        try
        {
            var signing = await _signing.GetActiveAsync(ct);
            var settings = await _signingSettings.GetForAsync(signing.Name, ct);
            var (configured, problem) = await ChooseTemplateAsync(contract, signing.Name, dto, ct);
            if (problem is not null) return BadRequest(problem);
            var templateId = configured?.TemplateId ?? dto!.TemplateId!.Trim();

            var recipients = HotelRecipients(contract.Hotel, settings.RecipientRole);
            // An amendment is compared with the version before it (cancelled rooms = previous count minus this count).
            var previous = contract.Version > 0
                ? await _db.Contracts.AsNoTracking().FirstOrDefaultAsync(x => x.ContractId == contract.ContractId && x.Version == contract.Version - 1, ct)
                : null;
            // The contract number on the document is the initial request, which for an amendment lives on an earlier version.
            var originalRequestId = ContractSigningTokens.OriginalRequestId(await _db.LodgingRequests.AsNoTracking()
                .Where(l => l.Contract != null && l.Contract.ContractId == contract.ContractId).ToListAsync(ct));
            var paidByCard = await _db.LookupValues.AsNoTracking()
                .Where(l => l.Category == LookupCategory.PaymentMethod && l.Code == contract.PaymentMethod)
                .Select(l => (bool?)l.IsCard).FirstOrDefaultAsync(ct);
            var values = SigningFieldMapping.Apply(ContractSigningTokens.Build(contract, dto?.Notes, previous, originalRequestId, paidByCard),
                SigningFieldMapping.Parse(configured?.FieldMapping));

            // Best effort: what the template actually defines. Never blocks creation.
            SigningTemplateDetails? template = null;
            try { template = await signing.GetTemplateDetailsAsync(templateId, ct); }
            catch (DocumentSigningException ex) { _logger.LogWarning(ex, "Could not read template {TemplateId} to check it.", templateId); }

            // Fill each variable and field the template really has, matching names loosely ("Hotel Name" = Hotel.Name);
            // the app's own names are still sent for templates that already use them.
            var tokens = new Dictionary<string, string>(values);
            Dictionary<string, string>? fields = null;
            if (template is not null)
            {
                foreach (var (name, value) in SigningValueMatcher.Match(template.Tokens, values)) tokens.TryAdd(name, value);
                fields = SigningValueMatcher.Match(template.Fields, values);
            }

            var created = await signing.CreateDocumentFromTemplateAsync(
                new CreateSigningDocumentRequest(templateId, ContractSigningTokens.DocumentName(contract), recipients, tokens, fields,
                    template?.BooleanFields is { Count: > 0 } b ? b.ToHashSet(StringComparer.OrdinalIgnoreCase) : null), ct);
            var warnings = SigningDocumentChecks.Warnings(template, values, recipients, settings.RecipientRole, signing.Name);

            contract.EnvelopeId = created.Id;
            contract.SigningProvider = signing.Name;
            contract.SigningStatus = string.IsNullOrWhiteSpace(created.Status) ? null : SigningStatuses.Normalize(created.Status);
            contract.SigningStatusCheckedAtUtc = contract.SigningStatus is null ? null : DateTime.UtcNow;
            contract.ErrorMessage = null;
            if (contract.Status == ContractStatus.Error) contract.Status = ContractStatus.Draft;
            _db.ContractLinks.Add(new ContractLink { ContractId = contract.Id, Name = signing.Name, Url = created.WebUrl, AdminOnly = true });
            await _db.SaveChangesAsync(ct);

            _logger.LogInformation("Signing document {DocumentId} created for contract {ContractId} v{Version} by {User}.",
                created.Id, contract.ContractId, contract.Version, _currentUser.UserName);
            return new SigningDocumentDto(created.Id, created.Name, created.Status, created.WebUrl, warnings.Count == 0 ? null : warnings);
        }
        catch (DocumentSigningException ex)
        {
            _logger.LogError(ex, "Unable to create the signing document for contract {ContractPk}.", id);
            contract.Status = ContractStatus.Error;
            contract.ErrorMessage = ex.Message.Length > 500 ? ex.Message[..500] : ex.Message;
            await _db.SaveChangesAsync(ct);
            return StatusCode(StatusCodes.Status502BadGateway, ex.Message);
        }
    }

    /// <summary>Admin-only. The active tool's templates, and which one this contract's document is created from unless another is chosen.</summary>
    [HttpGet("{id:int}/signing-templates")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<ContractTemplateOptionsDto>> GetSigningTemplates(int id, CancellationToken ct)
    {
        var contract = await _db.Contracts.AsNoTracking().Include(c => c.LodgingRequests).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract is null) return NotFound();
        if (_signing is null) return StatusCode(StatusCodes.Status503ServiceUnavailable, "Document signing is not available.");
        try
        {
            var provider = (await _signing.GetActiveAsync(ct)).Name;
            var templates = await TemplatesAsync(provider, ct);
            var use = ContractTemplateUse.For(contract);
            var matching = ContractTemplateUse.Matching(templates, use);
            return new ContractTemplateOptionsDto(provider, use, matching.Count == 1 ? matching[0].Id : null, templates.Select(t => t.ToDto()).ToList());
        }
        catch (DocumentSigningException ex)
        {
            return StatusCode(StatusCodes.Status502BadGateway, ex.Message);
        }
    }

    private Task<List<ContractTemplate>> TemplatesAsync(string provider, CancellationToken ct) =>
        _db.ContractTemplates.AsNoTracking().Where(t => t.Provider == provider).OrderBy(t => t.Id).ToListAsync(ct);

    /// <summary>The template to create from, or what is wrong. Both are null when the request names a tool template that is not set up in the app.</summary>
    private async Task<(ContractTemplate? Template, string? Problem)> ChooseTemplateAsync(Contract contract, string provider, CreateSigningDocumentDto? dto, CancellationToken ct)
    {
        var templates = await TemplatesAsync(provider, ct);
        var use = ContractTemplateUse.For(contract);
        var matching = ContractTemplateUse.Matching(templates, use);

        if (dto?.ContractTemplateId is { } chosen)
            return templates.FirstOrDefault(t => t.Id == chosen) is { } template ? (template, null) : (null, $"The chosen template is not set up for {provider}.");
        if (!string.IsNullOrWhiteSpace(dto?.TemplateId))
        {
            var templateId = dto.TemplateId.Trim();
            return (matching.Concat(templates).FirstOrDefault(t => t.TemplateId == templateId), null);
        }
        return matching.Count switch
        {
            1 => (matching[0], null),
            0 => (null, $"No {provider} template is set up for {ContractTemplateUse.Describe(use)}. Add one under Signing Provider on the Settings page."),
            _ => (null, $"More than one {provider} template is set up for {ContractTemplateUse.Describe(use)}. Choose one."),
        };
    }

    /// <summary>
    /// Admin-only, one call. Archives the document in the signing tool, then resets the contract: clears the document id and removes the admin-only
    /// link to it, so a new one can be generated. If the tool refuses, the contract is left as it was.
    /// </summary>
    [HttpDelete("{id:int}/signing-document")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> RemoveSigningDocument(int id, CancellationToken ct)
    {
        var contract = await _db.Contracts.Include(c => c.Links).FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contract is null) return NotFound();
        if (string.IsNullOrEmpty(contract.EnvelopeId)) return Conflict("This contract has no signing document.");
        if (contract.Status is not (ContractStatus.Draft or ContractStatus.Error))
            return Conflict("A signing document that has been sent cannot be removed here.");

        // The tool that made the document, which may not be the one chosen now.
        if (_signing?.Find(contract.SigningProvider) is not { } signing) return StatusCode(StatusCodes.Status503ServiceUnavailable, "Document signing is not available.");

        var documentId = contract.EnvelopeId;
        try { await signing.ArchiveDocumentAsync(documentId, ct); }
        catch (DocumentSigningException ex)
        {
            _logger.LogWarning(ex, "Could not archive signing document {DocumentId} for contract {ContractId}.", documentId, contract.ContractId);
            return StatusCode(StatusCodes.Status502BadGateway, ex.Message);
        }
        var links = contract.Links.Where(l => l.AdminOnly && l.Url.Contains(Uri.EscapeDataString(documentId), StringComparison.OrdinalIgnoreCase)).ToList();
        _db.ContractLinks.RemoveRange(links);
        contract.EnvelopeId = null;
        contract.SigningProvider = null;
        contract.SigningStatus = null;
        contract.SigningStatusCheckedAtUtc = null;
        contract.ErrorMessage = null;
        if (contract.Status == ContractStatus.Error) contract.Status = ContractStatus.Draft;
        await _db.SaveChangesAsync(ct);

        _logger.LogInformation("Signing document {DocumentId} removed from contract {ContractId} v{Version} by {User}.",
            documentId, contract.ContractId, contract.Version, _currentUser.UserName);
        return NoContent();
    }

    /// <summary>
    /// Reads each contract's current document status from the signing tool that holds it and saves it for the grid. Contracts with no document are
    /// skipped, and so are those whose document is already completed (it can't change again). A document the tool can't return is
    /// counted as failed and left as it was, without stopping the others. Any role may call it (the grid does on opening), so a
    /// contract read within the tool's <see cref="IDocumentSigningProvider.StatusCheckInterval"/> is skipped: many browsers cannot multiply the calls to the signing tool.
    /// </summary>
    [HttpPost("refresh-signing-status")]
    public async Task<ActionResult<RefreshSigningStatusResultDto>> RefreshSigningStatus(CancellationToken ct)
    {
        if (_signing is null) return StatusCode(StatusCodes.Status503ServiceUnavailable, "Document signing is not available.");

        var now = DateTime.UtcNow;
        var contracts = await _db.Contracts.Where(c => !c.IsHidden && c.EnvelopeId != null && c.EnvelopeId != "").ToListAsync(ct);
        var total = await _db.Contracts.CountAsync(c => !c.IsHidden, ct);
        var due = contracts
            .Where(c => !SigningStatuses.IsFinal(c.SigningStatus))
            .Select(c => (Contract: c, Tool: _signing.Find(c.SigningProvider)))
            .Where(x => x.Contract.SigningStatusCheckedAtUtc is not { } last || last < now - (x.Tool?.StatusCheckInterval ?? TimeSpan.Zero))
            .ToList();

        var failed = 0;
        foreach (var (contract, tool) in due)
        {
            try
            {
                if (tool is null) throw new DocumentSigningException($"Unknown signing provider '{contract.SigningProvider}'.");
                var document = await tool.GetDocumentAsync(contract.EnvelopeId!, ct);
                contract.SigningStatus = SigningStatuses.Normalize(document.Status) is { Length: > 0 } status ? status : null;
                contract.SigningStatusCheckedAtUtc = DateTime.UtcNow;
            }
            catch (DocumentSigningException ex)
            {
                failed++;
                _logger.LogWarning(ex, "Could not read the signing status of document {DocumentId} for contract {ContractId} v{Version}.",
                    contract.EnvelopeId, contract.ContractId, contract.Version);
            }
        }

        await _db.SaveChangesAsync(ct);
        return new RefreshSigningStatusResultDto(due.Count - failed, total - due.Count, failed);
    }

    private static List<SigningRecipient> HotelRecipients(Hotel? hotel, string role)
    {
        if (string.IsNullOrWhiteSpace(hotel?.ContactEmail)) return [];
        var parts = (hotel.ContactName ?? string.Empty).Split(' ', 2, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return [new SigningRecipient(hotel.ContactEmail.Trim(), parts.ElementAtOrDefault(0), parts.ElementAtOrDefault(1), role)];
    }
}
