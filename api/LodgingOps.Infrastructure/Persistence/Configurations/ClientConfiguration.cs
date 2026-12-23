using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class ClientConfiguration : IEntityTypeConfiguration<Client>
{
    public void Configure(EntityTypeBuilder<Client> builder)
    {
        builder.ToTable("Clients");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.RowVersion).IsRowVersion();

        builder.Property(c => c.FirstName).HasMaxLength(255).IsRequired();
        builder.Property(c => c.LastName).HasMaxLength(255).IsRequired();
        builder.Property(c => c.Status).HasConversion<string>().HasMaxLength(20);
        builder.Property(c => c.Notes).HasColumnType("nvarchar(max)");
        builder.Property(c => c.LockoutReason).HasMaxLength(255);
        builder.Property(c => c.RoomNumber).HasMaxLength(255);
        builder.Property(c => c.PetTypes).HasMaxLength(255);
        builder.Property(c => c.OtherPetType).HasMaxLength(255);
        builder.Property(c => c.CurrentLocation).HasMaxLength(255);
        builder.Property(c => c.RcCareCaseNumber).HasMaxLength(255);
        builder.Property(c => c.CreatedBy).HasMaxLength(256);
        builder.Property(c => c.ModifiedBy).HasMaxLength(256);

        builder.HasOne(c => c.DisasterResponse)
            .WithMany(d => d.Clients)
            .HasForeignKey(c => c.DisasterResponseId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(c => new { c.DisasterResponseId, c.LastName });
    }
}
