using LodgingOps.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>
/// Admin-only read access to the document signing tools (PandaDoc and DocuSign), through <see cref="IDocumentSigningProvider"/>.
/// Every read uses the tool chosen on the Settings page; the template reads also take <c>?provider=</c>, so a tool can be set up
/// before it is switched on.
/// </summary>
[ApiController]
[Route("api/signing")]
public class SigningController : ControllerBase
{
    private readonly IDocumentSigningProviders _signing;
    private readonly IApplicationDbContext _db;
    private readonly ILogger<SigningController> _logger;

    public SigningController(IDocumentSigningProviders signing, IApplicationDbContext db, ILogger<SigningController> logger)
    {
        _signing = signing;
        _db = db;
        _logger = logger;
    }

    /// <summary>The signing tools, which one is active, and what each still needs before it can create contract documents.</summary>
    [HttpGet("providers")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<SigningProviderDto>>> GetProviders(CancellationToken ct)
    {
        try
        {
            var active = (await _signing.GetActiveAsync(ct)).Name;
            var result = new List<SigningProviderDto>();
            foreach (var name in SigningProviders.All)
            {
                if (_signing.Find(name) is not { } tool) continue;
                var uses = await _db.ContractTemplates.AsNoTracking().Where(t => t.Provider == name).Select(t => t.UsedFor).ToListAsync(ct);
                var missing = (await tool.MissingCredentialsAsync(ct)).ToList();
                if (!uses.Contains(ContractTemplateUse.New)) missing.Add($"{name} template for a new contract");
                if (uses.All(u => u == ContractTemplateUse.New)) missing.Add($"{name} template for amendments");
                result.Add(new SigningProviderDto(name, name == active, missing.Count == 0, missing));
            }
            return result;
        }
        catch (DocumentSigningException ex)
        {
            return Failed(ex);
        }
    }

    /// <summary>The app values a template field can be mapped to, grouped by where they come from. A field named after one is filled without mapping.</summary>
    [HttpGet("values")]
    [Authorize(Policy = Policies.Admin)]
    public ActionResult<List<SigningValueDto>> GetValues() => SigningValueCatalog.All.Select(v => new SigningValueDto(v.Name, v.Label, v.Group)).ToList();

    [HttpGet("templates")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<SigningTemplateDto>>> GetTemplates([FromQuery] string? provider, CancellationToken ct)
    {
        if (UnknownProvider(provider) is { } problem) return BadRequest(problem);
        try
        {
            var templates = await (await ToolAsync(provider, ct)).ListTemplatesAsync(ct);
            return templates.Select(t => new SigningTemplateDto(t.Id, t.Name)).ToList();
        }
        catch (DocumentSigningException ex)
        {
            return Failed(ex);
        }
    }

    [HttpGet("templates/{templateId}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<SigningTemplateDetailsDto>> GetTemplate(string templateId, [FromQuery] string? provider, CancellationToken ct)
    {
        if (UnknownProvider(provider) is { } problem) return BadRequest(problem);
        try
        {
            var t = await (await ToolAsync(provider, ct)).GetTemplateDetailsAsync(templateId, ct);
            return new SigningTemplateDetailsDto(t.Id, t.Name, [.. t.Roles], [.. t.Tokens], [.. t.Fields]);
        }
        catch (DocumentSigningException ex)
        {
            return Failed(ex);
        }
    }

    /// <summary>Every token and field on a template, with the app value that fills each one by its name alone (a template's own mapping is not applied).</summary>
    [HttpGet("templates/{templateId}/fields")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<SigningTemplateFieldDto>>> GetTemplateFields(string templateId, [FromQuery] string? provider, CancellationToken ct)
    {
        if (UnknownProvider(provider) is { } problem) return BadRequest(problem);
        try
        {
            var tool = await ToolAsync(provider, ct);
            var fields = (await tool.GetTemplateDetailsAsync(templateId, ct)).FieldDetails ?? [];
            // Filling a template with each value's own name shows which value lands where, by the same rules as a real document.
            var names = ContractSigningTokens.ValueNames.ToDictionary(n => n);
            var filledBy = SigningValueMatcher.Match(fields.Where(f => f.Fillable).Select(f => f.Name), names);
            return fields.Select(f => new SigningTemplateFieldDto(f.Name, f.Type, f.Role, f.Fillable, f.HasDefault, f.Options?.ToList(),
                f.Fillable ? filledBy.GetValueOrDefault(f.Name) : null)).ToList();
        }
        catch (DocumentSigningException ex)
        {
            return Failed(ex);
        }
    }

    [HttpGet("documents")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<SigningDocumentDto>>> GetDocuments([FromQuery] string? search, CancellationToken ct)
    {
        try
        {
            var documents = await (await _signing.GetActiveAsync(ct)).ListDocumentsAsync(search, ct);
            return documents.Select(ToDto).ToList();
        }
        catch (DocumentSigningException ex)
        {
            return Failed(ex);
        }
    }

    [HttpGet("documents/{documentId}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<SigningDocumentDto>> GetDocument(string documentId, CancellationToken ct)
    {
        try
        {
            return ToDto(await (await _signing.GetActiveAsync(ct)).GetDocumentAsync(documentId, ct));
        }
        catch (DocumentSigningException ex)
        {
            return Failed(ex);
        }
    }

    private async Task<IDocumentSigningProvider> ToolAsync(string? provider, CancellationToken ct) =>
        string.IsNullOrWhiteSpace(provider) ? await _signing.GetActiveAsync(ct)
            : _signing.Find(provider) ?? throw new DocumentSigningException($"{provider} is not available.");

    private static string? UnknownProvider(string? provider) =>
        SigningProviders.Find(provider) is null ? $"provider must be one of: {string.Join(", ", SigningProviders.All)}." : null;

    private static SigningDocumentDto ToDto(SigningDocument d) => new(d.Id, d.Name, d.Status, d.WebUrl);

    private ObjectResult Failed(DocumentSigningException ex)
    {
        _logger.LogError(ex, "The document signing tool call failed.");
        return StatusCode(StatusCodes.Status502BadGateway, ex.Message);
    }
}
