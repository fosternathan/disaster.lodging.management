using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RenameContractNumberToContractId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "ContractNumber",
                table: "Contracts",
                newName: "ContractId");

            migrationBuilder.RenameIndex(
                name: "IX_Contracts_ContractNumber",
                table: "Contracts",
                newName: "IX_Contracts_ContractId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "ContractId",
                table: "Contracts",
                newName: "ContractNumber");

            migrationBuilder.RenameIndex(
                name: "IX_Contracts_ContractId",
                table: "Contracts",
                newName: "IX_Contracts_ContractNumber");
        }
    }
}
