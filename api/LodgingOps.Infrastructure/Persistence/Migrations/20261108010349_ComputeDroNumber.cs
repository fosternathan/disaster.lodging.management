using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ComputeDroNumber : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_DisasterResponses_DroNumber",
                table: "DisasterResponses");

            migrationBuilder.DropColumn(
                name: "DroNumber",
                table: "DisasterResponses");

            migrationBuilder.CreateIndex(
                name: "IX_DisasterResponses_DrNumber_FiscalYear",
                table: "DisasterResponses",
                columns: new[] { "DrNumber", "FiscalYear" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_DisasterResponses_DrNumber_FiscalYear",
                table: "DisasterResponses");

            migrationBuilder.AddColumn<string>(
                name: "DroNumber",
                table: "DisasterResponses",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                defaultValue: "");

            // Restore the previously stored format ("DR{Number}-{FY%100}") so the unique index can be rebuilt.
            migrationBuilder.Sql(
                "UPDATE DisasterResponses SET DroNumber = CONCAT('DR', DrNumber, '-', RIGHT('0' + CAST(FiscalYear % 100 AS varchar(2)), 2));");

            migrationBuilder.CreateIndex(
                name: "IX_DisasterResponses_DroNumber",
                table: "DisasterResponses",
                column: "DroNumber",
                unique: true);
        }
    }
}
