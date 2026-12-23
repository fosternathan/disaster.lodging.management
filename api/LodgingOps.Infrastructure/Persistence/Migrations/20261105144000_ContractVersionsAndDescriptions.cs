using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations;

/// <inheritdoc />
public partial class ContractVersionsAndDescriptions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Contracts_ContractId",
            table: "Contracts");

        migrationBuilder.AddColumn<int>(
            name: "Version",
            table: "Contracts",
            type: "int",
            nullable: false,
            defaultValue: 1);

        migrationBuilder.AddColumn<string>(
            name: "ChangeDescription",
            table: "Contracts",
            type: "nvarchar(max)",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_Contracts_ContractId_Version",
            table: "Contracts",
            columns: new[] { "ContractId", "Version" },
            unique: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Contracts_ContractId_Version",
            table: "Contracts");

        migrationBuilder.DropColumn(name: "Version", table: "Contracts");
        migrationBuilder.DropColumn(name: "ChangeDescription", table: "Contracts");

        migrationBuilder.CreateIndex(
            name: "IX_Contracts_ContractId",
            table: "Contracts",
            column: "ContractId",
            unique: true);
    }
}
