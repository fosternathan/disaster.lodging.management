using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class LodgingRequestConfiguration : IEntityTypeConfiguration<LodgingRequest>
{
    public void Configure(EntityTypeBuilder<LodgingRequest> builder)
    {
        builder.ToTable("LodgingRequests");
        builder.HasKey(l => l.Id);

        builder.Property(l => l.RowVersion).IsRowVersion();
        builder.Property(l => l.RequestId).HasMaxLength(50).IsRequired();
        builder.HasIndex(l => l.RequestId).IsUnique();

        builder.Property(l => l.RequestorName).HasMaxLength(255);
        builder.Property(l => l.RequestorEmail).HasMaxLength(255).IsRequired();
        builder.Property(l => l.ActionType).HasMaxLength(50);
        builder.Property(l => l.Status).HasMaxLength(50);
        builder.Property(l => l.Notes).HasColumnType("nvarchar(max)");
        builder.Property(l => l.StaffRequestNumber).HasMaxLength(255);
        builder.Property(l => l.CreatedBy).HasMaxLength(256);
        builder.Property(l => l.ModifiedBy).HasMaxLength(256);

        builder.HasOne(l => l.DisasterResponse)
            .WithMany(d => d.LodgingRequests)
            .HasForeignKey(l => l.DisasterResponseId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(l => l.Client)
            .WithMany(c => c.LodgingRequests)
            .HasForeignKey(l => l.ClientId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(l => l.Hotel)
            .WithMany(h => h.LodgingRequests)
            .HasForeignKey(l => l.HotelId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(l => l.Contract)
            .WithMany(c => c.LodgingRequests)
            .HasForeignKey(l => l.ContractId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(l => new { l.DisasterResponseId, l.Status });
    }
}
