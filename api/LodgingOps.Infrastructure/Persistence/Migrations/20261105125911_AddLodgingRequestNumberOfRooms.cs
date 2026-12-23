using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddLodgingRequestNumberOfRooms : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "NumberOfRooms",
                table: "LodgingRequests",
                type: "int",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "NumberOfRooms",
                table: "LodgingRequests");
        }
    }
}
