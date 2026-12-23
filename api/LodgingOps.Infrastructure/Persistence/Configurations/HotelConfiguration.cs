using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class HotelConfiguration : IEntityTypeConfiguration<Hotel>
{
    public void Configure(EntityTypeBuilder<Hotel> builder)
    {
        builder.ToTable("Hotels");
        builder.HasKey(h => h.Id);
        builder.Property(h => h.RowVersion).IsRowVersion();

        builder.Property(h => h.Name).HasMaxLength(255).IsRequired();
        builder.Property(h => h.AddressLine1).HasMaxLength(255);
        builder.Property(h => h.AddressLine2).HasMaxLength(255);
        builder.Property(h => h.City).HasMaxLength(255);
        builder.Property(h => h.StateCode).HasMaxLength(2);
        builder.Property(h => h.ZipCode).HasMaxLength(20);
        builder.Property(h => h.ContactName).HasMaxLength(255);
        builder.Property(h => h.ContactPhone).HasMaxLength(50);
        builder.Property(h => h.ContactEmail).HasMaxLength(255);
        builder.Property(h => h.Notes).HasColumnType("nvarchar(max)");
        builder.Property(h => h.DefaultPaymentMethod).HasMaxLength(50);
        builder.Property(h => h.DefaultCancellationPolicy).HasMaxLength(50);
        builder.Property(h => h.CreatedBy).HasMaxLength(256);
        builder.Property(h => h.ModifiedBy).HasMaxLength(256);
        // 6 decimal places (~11cm precision) is more than enough for geocoded coordinates.
        builder.Property(h => h.Latitude).HasColumnType("decimal(9,6)");
        builder.Property(h => h.Longitude).HasColumnType("decimal(9,6)");

        builder.HasIndex(h => h.Name);
    }
}
