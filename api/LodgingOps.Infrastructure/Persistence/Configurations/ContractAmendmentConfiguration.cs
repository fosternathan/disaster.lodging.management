using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class ContractAmendmentConfiguration : IEntityTypeConfiguration<ContractAmendment>
{
    public void Configure(EntityTypeBuilder<ContractAmendment> builder)
    {
        builder.ToTable("ContractAmendments");
        builder.HasKey(a => a.Id);

        builder.Property(a => a.AmendmentId).HasMaxLength(50).IsRequired();
        builder.HasIndex(a => a.AmendmentId).IsUnique();
        builder.HasIndex(a => new { a.ContractId, a.Sequence }).IsUnique();

        builder.Property(a => a.ChangeDescription).HasColumnType("nvarchar(max)");
        builder.Property(a => a.Status).HasConversion<string>().HasMaxLength(20);
        builder.Property(a => a.EnvelopeId).HasMaxLength(255);
        builder.Property(a => a.SignedDocumentPath).HasMaxLength(500);
        builder.Property(a => a.ErrorMessage).HasColumnType("nvarchar(max)");
        builder.Property(a => a.CreatedBy).HasMaxLength(256);
        builder.Property(a => a.ModifiedBy).HasMaxLength(256);

        builder.HasOne(a => a.Contract)
            .WithMany(c => c.Amendments)
            .HasForeignKey(a => a.ContractId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(a => a.LodgingRequest)
            .WithMany(l => l.ContractAmendments)
            .HasForeignKey(a => a.LodgingRequestId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
