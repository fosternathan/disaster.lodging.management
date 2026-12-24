using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class ContractDocumentConfiguration : IEntityTypeConfiguration<ContractDocument>
{
    public void Configure(EntityTypeBuilder<ContractDocument> builder)
    {
        builder.ToTable("ContractDocuments");
        builder.HasKey(d => d.Id);

        builder.Property(d => d.FileName).HasMaxLength(260).IsRequired();
        builder.Property(d => d.ContentType).HasMaxLength(255).IsRequired();
        builder.Property(d => d.StoragePath).HasMaxLength(500).IsRequired();
        builder.Property(d => d.Category).HasMaxLength(DocumentCategory.MaxLength).IsRequired().HasDefaultValue(DocumentCategory.Contract);
        builder.Property(d => d.CreatedBy).HasMaxLength(256);
        builder.Property(d => d.ModifiedBy).HasMaxLength(256);

        builder.HasOne(d => d.Contract)
            .WithMany(c => c.Documents)
            .HasForeignKey(d => d.ContractId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class ContractLinkConfiguration : IEntityTypeConfiguration<ContractLink>
{
    public void Configure(EntityTypeBuilder<ContractLink> builder)
    {
        builder.ToTable("ContractLinks");
        builder.HasKey(l => l.Id);

        builder.Property(l => l.Name).HasMaxLength(255).IsRequired();
        builder.Property(l => l.Url).HasMaxLength(2048).IsRequired();
        builder.Property(l => l.CreatedBy).HasMaxLength(256);
        builder.Property(l => l.ModifiedBy).HasMaxLength(256);

        builder.HasOne(l => l.Contract)
            .WithMany(c => c.Links)
            .HasForeignKey(l => l.ContractId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class ContractTaxConfiguration : IEntityTypeConfiguration<ContractTax>
{
    public void Configure(EntityTypeBuilder<ContractTax> builder)
    {
        builder.ToTable("ContractTaxes");
        builder.HasKey(t => t.Id);
        builder.Property(t => t.Amount).HasColumnType("decimal(10,4)");
        builder.Property(t => t.CreatedBy).HasMaxLength(256);
        builder.Property(t => t.ModifiedBy).HasMaxLength(256);

        builder.HasOne(t => t.Contract)
            .WithMany(c => c.AdditionalTaxes)
            .HasForeignKey(t => t.ContractId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(t => t.TaxType)
            .WithMany()
            .HasForeignKey(t => t.TaxTypeId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
