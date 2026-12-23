using LodgingOps.Api.Auth;
using Microsoft.AspNetCore.Authorization;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using Microsoft.AspNetCore.Mvc;

namespace LodgingOps.Api.Controllers;

/// <summary>Admin-only read access to the document signing tool (PandaDoc), through <see cref="IDocumentSigningProvider"/>.</summary>
[ApiController]
[Route("api/signing")]
public class SigningController : ControllerBase
{
    private readonly ICurrentUserService _currentUser;
    private readonly IDocumentSigningProvider _signing;
    private readonly ILogger<SigningController> _logger;

    public SigningController(ICurrentUserService currentUser, IDocumentSigningProvider signing, ILogger<SigningController> logger)
    {
        _currentUser = currentUser;
        _signing = signing;
        _logger = logger;
    }

    [HttpGet("templates")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<SigningTemplateDto>>> GetTemplates(CancellationToken ct)
    {
        try
        {
            var templates = await _signing.ListTemplatesAsync(ct);
            return templates.Select(t => new SigningTemplateDto(t.Id, t.Name)).ToList();
        }
        catch (DocumentSigningException ex)
        {
            return Failed(ex);
        }
    }

    [HttpGet("templates/{templateId}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<SigningTemplateDetailsDto>> GetTemplate(string templateId, CancellationToken ct)
    {
        try
        {
            var t = await _signing.GetTemplateDetailsAsync(templateId, ct);
            return new SigningTemplateDetailsDto(t.Id, t.Name, [.. t.Roles], [.. t.Tokens], [.. t.Fields]);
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
            var documents = await _signing.ListDocumentsAsync(search, ct);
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
            return ToDto(await _signing.GetDocumentAsync(documentId, ct));
        }
        catch (DocumentSigningException ex)
        {
            return Failed(ex);
        }
    }

    private static SigningDocumentDto ToDto(SigningDocument d) => new(d.Id, d.Name, d.Status, d.WebUrl);

    private ObjectResult Failed(DocumentSigningException ex)
    {
        _logger.LogError(ex, "The document signing tool call failed.");
        return StatusCode(StatusCodes.Status502BadGateway, ex.Message);
    }
}
