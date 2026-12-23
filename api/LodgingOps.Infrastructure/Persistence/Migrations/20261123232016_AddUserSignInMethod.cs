using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddUserSignInMethod : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SignInMethod",
                table: "AppUsers",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: false,
                // Existing users keep both ways in (emailed code and Microsoft) until an administrator chooses one.
                defaultValue: "Either");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SignInMethod",
                table: "AppUsers");
        }
    }
}
