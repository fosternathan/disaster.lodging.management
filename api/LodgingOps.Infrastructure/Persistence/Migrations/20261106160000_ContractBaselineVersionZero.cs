using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations;

public partial class ContractBaselineVersionZero : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Existing contracts were all introduced as version 1. Shift each
        // version down by one so originals become 0 and amendments start at 1.
        migrationBuilder.Sql("UPDATE [dbo].[Contracts] SET [Version] = [Version] - 1;");

        migrationBuilder.AlterColumn<int>(
            name: "Version",
            table: "Contracts",
            type: "int",
            nullable: false,
            defaultValue: 0,
            oldClrType: typeof(int),
            oldType: "int",
            oldDefaultValue: 1);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("UPDATE [dbo].[Contracts] SET [Version] = [Version] + 1;");

        migrationBuilder.AlterColumn<int>(
            name: "Version",
            table: "Contracts",
            type: "int",
            nullable: false,
            defaultValue: 1,
            oldClrType: typeof(int),
            oldType: "int",
            oldDefaultValue: 0);
    }
}
