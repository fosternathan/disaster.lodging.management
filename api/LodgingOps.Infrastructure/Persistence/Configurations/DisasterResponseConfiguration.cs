using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class DisasterResponseConfiguration : IEntityTypeConfiguration<DisasterResponse>
{
    public void Configure(EntityTypeBuilder<DisasterResponse> builder)
    {
        builder.ToTable("DisasterResponses");
        builder.HasKey(d => d.Id);
        builder.Property(d => d.RowVersion).IsRowVersion();

        builder.Property(d => d.Name).HasMaxLength(255).IsRequired();
        // DroNumber is calculated from DrNumber + FiscalYear, not stored; uniqueness is enforced on its inputs.
        builder.Ignore(d => d.DroNumber);
        builder.HasIndex(d => new { d.DrNumber, d.FiscalYear }).IsUnique();

        builder.Property(d => d.Status).HasConversion<string>().HasMaxLength(20);

        builder.Property(d => d.CreatedBy).HasMaxLength(256);
        builder.Property(d => d.ModifiedBy).HasMaxLength(256);

        builder.HasMany(d => d.FeatureFlags)
            .WithOne(f => f.DisasterResponse)
            .HasForeignKey(f => f.DisasterResponseId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Property(d => d.AllowStaffRequests).HasDefaultValue(true);
        builder.Property(d => d.AllowClientRequests).HasDefaultValue(true);

        builder.HasMany(d => d.Users)
            .WithOne(u => u.DisasterResponse)
            .HasForeignKey(u => u.DisasterResponseId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class DisasterResponseUserConfiguration : IEntityTypeConfiguration<DisasterResponseUser>
{
    public void Configure(EntityTypeBuilder<DisasterResponseUser> builder)
    {
        builder.ToTable("DisasterResponseUsers");
        builder.HasKey(u => u.Id);
        builder.Property(u => u.UserEmail).HasMaxLength(256).IsRequired();
        builder.HasIndex(u => new { u.DisasterResponseId, u.UserEmail }).IsUnique();
    }
}

public class LodgingRequestIntakeConfiguration : IEntityTypeConfiguration<LodgingRequestIntake>
{
    public void Configure(EntityTypeBuilder<LodgingRequestIntake> builder)
    {
        builder.ToTable("LodgingRequestIntakes");
        builder.HasKey(i => i.Id);
        builder.HasIndex(i => i.LodgingRequestId).IsUnique();
        builder.HasOne(i => i.LodgingRequest).WithOne(l => l.Intake)
            .HasForeignKey<LodgingRequestIntake>(i => i.LodgingRequestId).OnDelete(DeleteBehavior.Cascade);

        builder.Property(i => i.SubmitterName).HasMaxLength(500);
        builder.Property(i => i.SubmitterPhone).HasMaxLength(50);
        builder.Property(i => i.CurrentLocation).HasMaxLength(500);
        builder.Property(i => i.CurrentRoomNumber).HasMaxLength(50);
        builder.Property(i => i.DesiredLocation).HasMaxLength(500);
        builder.Property(i => i.EventReason).HasMaxLength(500);
        builder.Property(i => i.MultiRoomReason).HasMaxLength(500);
        builder.Property(i => i.MultiRoomSupportingReason).HasMaxLength(500);
        builder.Property(i => i.ResponderNames).HasMaxLength(1000);
        builder.Property(i => i.GroupActivity).HasMaxLength(500);
        builder.Property(i => i.NewWorkLocation).HasMaxLength(500);
        builder.Property(i => i.NightsOrCheckOut).HasMaxLength(500);
        builder.Property(i => i.SleptLastNight).HasMaxLength(500);
        builder.Property(i => i.Airport).HasMaxLength(500);
        builder.Property(i => i.FlightDeparture).HasMaxLength(500);
    }
}

public class DisasterResponseFeatureFlagConfiguration : IEntityTypeConfiguration<DisasterResponseFeatureFlag>
{
    public void Configure(EntityTypeBuilder<DisasterResponseFeatureFlag> builder)
    {
        builder.ToTable("DisasterResponseFeatureFlags");
        builder.HasKey(f => f.Id);

        builder.Property(f => f.FeatureKey).HasMaxLength(50).IsRequired();
        builder.HasIndex(f => new { f.DisasterResponseId, f.FeatureKey }).IsUnique();
    }
}
