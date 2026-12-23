using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPaymentMethodDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsCard",
                table: "LookupValues",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "RequiresDescription",
                table: "LookupValues",
                type: "bit",
                nullable: false,
                defaultValue: false);

            // The two built-in methods keep asking for what they asked for before.
            migrationBuilder.Sql("UPDATE LookupValues SET RequiresDescription = 1 WHERE Category = 'PaymentMethod' AND Code = 'DirectBill'");
            migrationBuilder.Sql("UPDATE LookupValues SET IsCard = 1 WHERE Category = 'PaymentMethod' AND Code = 'CreditCard'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "IsCard",
                table: "LookupValues");

            migrationBuilder.DropColumn(
                name: "RequiresDescription",
                table: "LookupValues");
        }
    }
}
