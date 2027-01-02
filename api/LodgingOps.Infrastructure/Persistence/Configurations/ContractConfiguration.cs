using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class ContractConfiguration : IEntityTypeConfiguration<Contract>
{
    public void Configure(EntityTypeBuilder<Contract> builder)
    {
        builder.ToTable("Contracts");
        builder.HasKey(c => c.Id);

        builder.HasIndex(c => new { c.ContractId, c.Version }).IsUnique();

        builder.Property(c => c.RowVersion).IsRowVersion();
        builder.Property(c => c.Version).HasDefaultValue(0);
        builder.Property(c => c.ChangeDescription).HasColumnType("nvarchar(max)");

        builder.Property(c => c.ReservationType).HasMaxLength(50);
        builder.Property(c => c.CancellationPolicy).HasMaxLength(50);
        builder.Property(c => c.PaymentMethod).HasMaxLength(50);
        builder.Property(c => c.Status).HasConversion<string>().HasMaxLength(20);

        builder.Property(c => c.CardLastFour).HasMaxLength(4);
        builder.Property(c => c.DirectBillPoNumber).HasMaxLength(255);
        builder.Property(c => c.ConfirmationNumber).HasMaxLength(255);
        builder.Property(c => c.EnvelopeId).HasMaxLength(255);
        builder.Property(c => c.SigningProvider).HasMaxLength(20);
        builder.Property(c => c.SigningStatus).HasMaxLength(50);
        builder.Property(c => c.SignedDocumentPath).HasMaxLength(500);
        builder.Property(c => c.ErrorMessage).HasColumnType("nvarchar(max)");
        builder.Property(c => c.Notes).HasColumnType("nvarchar(max)");
        builder.Property(c => c.CreatedBy).HasMaxLength(256);
        builder.Property(c => c.ModifiedBy).HasMaxLength(256);

        foreach (var rateProperty in new[] { nameof(Contract.SingleRoomRate), nameof(Contract.DoubleRoomRate), nameof(Contract.AdaRoomRate), nameof(Contract.ConferenceRoomRate), nameof(Contract.CardFundedAmount), nameof(Contract.DailyPetFee), nameof(Contract.OneTimePetFee), nameof(Contract.DailyParkingFee) })
        {
            builder.Property(rateProperty).HasColumnType("decimal(10,2)");
        }
        builder.Property(c => c.DailyTaxRate).HasColumnType("decimal(6,4)");
        foreach (var taxProperty in new[] { nameof(Contract.SingleRoomDailyTax), nameof(Contract.DoubleRoomDailyTax), nameof(Contract.AdaRoomDailyTax), nameof(Contract.ConferenceRoomDailyTax) })
            builder.Property(taxProperty).HasColumnType("decimal(6,4)");

        builder.HasOne(c => c.DisasterResponse)
            .WithMany(d => d.Contracts)
            .HasForeignKey(c => c.DisasterResponseId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(c => c.Hotel)
            .WithMany(h => h.Contracts)
            .HasForeignKey(c => c.HotelId)
            .OnDelete(DeleteBehavior.Restrict);
    }
}
