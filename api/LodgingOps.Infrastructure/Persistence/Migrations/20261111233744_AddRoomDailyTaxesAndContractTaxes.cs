using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddRoomDailyTaxesAndContractTaxes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "AdaRoomDailyTax",
                table: "Contracts",
                type: "decimal(6,4)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ConferenceRoomDailyTax",
                table: "Contracts",
                type: "decimal(6,4)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "DoubleRoomDailyTax",
                table: "Contracts",
                type: "decimal(6,4)",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "SingleRoomDailyTax",
                table: "Contracts",
                type: "decimal(6,4)",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ContractTaxes",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ContractId = table.Column<int>(type: "int", nullable: false),
                    TaxTypeId = table.Column<int>(type: "int", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(10,4)", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ContractTaxes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ContractTaxes_Contracts_ContractId",
                        column: x => x.ContractId,
                        principalTable: "Contracts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ContractTaxes_LookupValues_TaxTypeId",
                        column: x => x.TaxTypeId,
                        principalTable: "LookupValues",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ContractTaxes_ContractId",
                table: "ContractTaxes",
                column: "ContractId");

            migrationBuilder.CreateIndex(
                name: "IX_ContractTaxes_TaxTypeId",
                table: "ContractTaxes",
                column: "TaxTypeId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ContractTaxes");

            migrationBuilder.DropColumn(
                name: "AdaRoomDailyTax",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "ConferenceRoomDailyTax",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "DoubleRoomDailyTax",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "SingleRoomDailyTax",
                table: "Contracts");
        }
    }
}
