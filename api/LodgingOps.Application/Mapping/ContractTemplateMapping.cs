using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;

namespace LodgingOps.Application.Mapping;

public static class ContractTemplateMapping
{
    public static ContractTemplateDto ToDto(this ContractTemplate t) => new(t.Id, t.Provider, t.TemplateId, t.TemplateName, t.Description, t.UsedFor,
        SigningFieldMapping.Parse(t.FieldMapping).Select(p => new TemplateFieldMappingDto(p.Key, p.Value)).ToList());
}
