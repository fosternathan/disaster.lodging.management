using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddContractSigningProvider : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SigningProvider",
                table: "Contracts",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: true);

            // Until now PandaDoc was the only signing tool, so every existing document is there.
            migrationBuilder.Sql("UPDATE [Contracts] SET [SigningProvider] = N'PandaDoc' WHERE [EnvelopeId] IS NOT NULL AND [EnvelopeId] <> N'';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SigningProvider",
                table: "Contracts");
        }
    }
}
