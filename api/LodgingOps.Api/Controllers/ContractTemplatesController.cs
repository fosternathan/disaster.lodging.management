using LodgingOps.Api.Auth;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LodgingOps.Api.Controllers;

/// <summary>Admin-only. The signing templates contracts are created from, for each signing tool, with what each is for and its field mapping.</summary>
[ApiController]
[Route("api/contract-templates")]
public class ContractTemplatesController(IApplicationDbContext db) : ControllerBase
{
    /// <param name="provider">PandaDoc or DocuSign; every tool's templates when omitted.</param>
    [HttpGet]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<List<ContractTemplateDto>>> GetAll([FromQuery] string? provider, CancellationToken ct)
    {
        var tool = SigningProviders.Find(provider);
        if (tool is null) return BadRequest(ProviderProblem);
        var items = await db.ContractTemplates.AsNoTracking()
            .Where(t => string.IsNullOrWhiteSpace(provider) || t.Provider == tool).OrderBy(t => t.Id).ToListAsync(ct);
        return items.Select(t => t.ToDto()).ToList();
    }

    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<ContractTemplateDto>> Create(UpsertContractTemplateDto dto, CancellationToken ct)
    {
        var entity = new ContractTemplate();
        if (Apply(dto, entity) is { } problem) return BadRequest(problem);
        db.ContractTemplates.Add(entity);
        await db.SaveChangesAsync(ct);
        return CreatedAtAction(nameof(GetAll), entity.ToDto());
    }

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ActionResult<ContractTemplateDto>> Update(int id, UpsertContractTemplateDto dto, CancellationToken ct)
    {
        var entity = await db.ContractTemplates.FindAsync([id], ct);
        if (entity is null) return NotFound();
        if (Apply(dto, entity) is { } problem) return BadRequest(problem);
        await db.SaveChangesAsync(ct);
        return entity.ToDto();
    }

    /// <summary>Stops offering the template. Nothing changes in the signing tool, and documents already created from it stay.</summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id, CancellationToken ct)
    {
        var entity = await db.ContractTemplates.FindAsync([id], ct);
        if (entity is null) return NotFound();
        db.ContractTemplates.Remove(entity);
        await db.SaveChangesAsync(ct);
        return NoContent();
    }

    private static string ProviderProblem => $"Provider must be one of: {string.Join(", ", SigningProviders.All)}.";

    /// <summary>Checks everything before changing the entity; returns what is wrong, or null.</summary>
    private static string? Apply(UpsertContractTemplateDto dto, ContractTemplate entity)
    {
        if (string.IsNullOrWhiteSpace(dto.Provider) || SigningProviders.Find(dto.Provider) is not { } provider) return ProviderProblem;
        var templateId = dto.TemplateId?.Trim() ?? string.Empty;
        if (templateId.Length == 0) return "Template is required.";
        if (templateId.Length > ContractTemplate.TemplateIdMaxLength) return $"Template can be up to {ContractTemplate.TemplateIdMaxLength} characters.";
        var name = string.IsNullOrWhiteSpace(dto.TemplateName) ? templateId : dto.TemplateName.Trim();
        var description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim();
        if (description?.Length > ContractTemplate.DescriptionMaxLength) return $"Description can be up to {ContractTemplate.DescriptionMaxLength} characters.";
        if (ContractTemplateUse.Find(dto.UsedFor) is not { } usedFor) return $"Used for must be one of: {string.Join(", ", ContractTemplateUse.All)}.";
        var pairs = dto.FieldMappings ?? [];
        if (SigningFieldMapping.Validate(pairs.Select(p => ((string?)p.Field, (string?)p.Value)).ToList()) is { } problem) return problem;

        entity.Provider = provider;
        entity.TemplateId = templateId;
        entity.TemplateName = name.Length > ContractTemplate.TemplateNameMaxLength ? name[..ContractTemplate.TemplateNameMaxLength] : name;
        entity.Description = description;
        entity.UsedFor = usedFor;
        entity.FieldMapping = SigningFieldMapping.Format(pairs.Select(p => (p.Field, p.Value)));
        return null;
    }
}
