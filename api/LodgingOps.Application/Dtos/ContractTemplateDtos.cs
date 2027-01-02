namespace LodgingOps.Application.Dtos;

/// <summary>One template field and the app value that fills it.</summary>
public record TemplateFieldMappingDto(string Field, string Value);

/// <summary>A signing template contracts are created from. <see cref="Id"/> is the app's own; <see cref="TemplateId"/> is the signing tool's.</summary>
public record ContractTemplateDto(int Id, string Provider, string TemplateId, string TemplateName, string? Description, string UsedFor, List<TemplateFieldMappingDto> FieldMappings);

public record UpsertContractTemplateDto(string? Provider, string? TemplateId, string? TemplateName, string? Description, string? UsedFor, List<TemplateFieldMappingDto>? FieldMappings);

/// <summary>The templates a contract's document can be created from.</summary>
/// <param name="UsedFor">What this contract's document is (new, extension, cancellation or modification).</param>
/// <param name="SuggestedId">The template used when none is chosen; null when none fits, or several do and one must be chosen.</param>
public record ContractTemplateOptionsDto(string Provider, string UsedFor, int? SuggestedId, List<ContractTemplateDto> Templates);

/// <summary>An app value a template field can be mapped to.</summary>
public record SigningValueDto(string Name, string Label, string Group);
