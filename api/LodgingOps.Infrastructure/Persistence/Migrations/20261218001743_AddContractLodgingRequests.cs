using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddContractLodgingRequests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ContractLodgingRequests",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ContractId = table.Column<int>(type: "int", nullable: false),
                    LodgingRequestId = table.Column<int>(type: "int", nullable: false),
                    NumberSingleRoomsAssigned = table.Column<int>(type: "int", nullable: false),
                    NumberDoubleRoomsAssigned = table.Column<int>(type: "int", nullable: false),
                    NumberAdaRoomsAssigned = table.Column<int>(type: "int", nullable: false),
                    NumberConferenceRoomsAssigned = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ContractLodgingRequests", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ContractLodgingRequests_Contracts_ContractId",
                        column: x => x.ContractId,
                        principalTable: "Contracts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ContractLodgingRequests_LodgingRequests_LodgingRequestId",
                        column: x => x.LodgingRequestId,
                        principalTable: "LodgingRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ContractLodgingRequests_ContractId_LodgingRequestId",
                table: "ContractLodgingRequests",
                columns: new[] { "ContractId", "LodgingRequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ContractLodgingRequests_LodgingRequestId",
                table: "ContractLodgingRequests",
                column: "LodgingRequestId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ContractLodgingRequests");
        }
    }
}
