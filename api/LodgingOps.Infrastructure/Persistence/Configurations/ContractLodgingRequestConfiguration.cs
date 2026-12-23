using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class ContractLodgingRequestConfiguration : IEntityTypeConfiguration<ContractLodgingRequest>
{
    public void Configure(EntityTypeBuilder<ContractLodgingRequest> builder)
    {
        builder.ToTable("ContractLodgingRequests");
        builder.HasKey(l => l.Id);
        builder.HasIndex(l => new { l.ContractId, l.LodgingRequestId }).IsUnique();
        builder.Property(l => l.CreatedBy).HasMaxLength(256);
        builder.Property(l => l.ModifiedBy).HasMaxLength(256);

        builder.HasOne(l => l.Contract)
            .WithMany(c => c.AdditionalLodgingRequests)
            .HasForeignKey(l => l.ContractId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(l => l.LodgingRequest)
            .WithMany(r => r.AdditionalContracts)
            .HasForeignKey(l => l.LodgingRequestId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
