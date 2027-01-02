using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class ContractTemplateConfiguration : IEntityTypeConfiguration<ContractTemplate>
{
    public void Configure(EntityTypeBuilder<ContractTemplate> builder)
    {
        builder.ToTable("ContractTemplates");
        builder.HasKey(t => t.Id);
        builder.Property(t => t.Provider).HasMaxLength(20).IsRequired();
        builder.Property(t => t.TemplateId).HasMaxLength(ContractTemplate.TemplateIdMaxLength).IsRequired();
        builder.Property(t => t.TemplateName).HasMaxLength(ContractTemplate.TemplateNameMaxLength).IsRequired();
        builder.Property(t => t.Description).HasMaxLength(ContractTemplate.DescriptionMaxLength);
        builder.Property(t => t.UsedFor).HasMaxLength(20).IsRequired();
        builder.Property(t => t.FieldMapping).HasColumnType("nvarchar(max)").IsRequired();
        builder.Property(t => t.CreatedBy).HasMaxLength(256);
        builder.Property(t => t.ModifiedBy).HasMaxLength(256);
        builder.HasIndex(t => t.Provider);
    }
}
