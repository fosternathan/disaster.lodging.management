using LodgingOps.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace LodgingOps.Infrastructure.Persistence.Configurations;

public class ImportLogEntryConfiguration : IEntityTypeConfiguration<ImportLogEntry>
{
    public void Configure(EntityTypeBuilder<ImportLogEntry> builder)
    {
        builder.ToTable("ImportLog");
        builder.HasKey(i => i.Id);

        builder.Property(i => i.MessageId).HasMaxLength(450).IsRequired();
        builder.Property(i => i.Subject).HasMaxLength(500).IsRequired();
        builder.Property(i => i.FromAddress).HasMaxLength(320).IsRequired();
        builder.Property(i => i.Outcome).HasConversion<string>().HasMaxLength(30);
        builder.Property(i => i.Message).HasMaxLength(2000).IsRequired();
        builder.Property(i => i.RequestId).HasMaxLength(50);

        builder.HasIndex(i => i.MessageId);
        builder.HasIndex(i => i.ProcessedAtUtc);
    }
}
