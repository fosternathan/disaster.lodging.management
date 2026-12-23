using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDrUsersAndRequestIntake : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "AllowClientRequests",
                table: "DisasterResponses",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<bool>(
                name: "AllowStaffRequests",
                table: "DisasterResponses",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.CreateTable(
                name: "DisasterResponseUsers",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    DisasterResponseId = table.Column<int>(type: "int", nullable: false),
                    UserEmail = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DisasterResponseUsers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DisasterResponseUsers_DisasterResponses_DisasterResponseId",
                        column: x => x.DisasterResponseId,
                        principalTable: "DisasterResponses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "LodgingRequestIntakes",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    LodgingRequestId = table.Column<int>(type: "int", nullable: false),
                    SubmitterName = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    SubmitterPhone = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    IsNewClient = table.Column<bool>(type: "bit", nullable: true),
                    CurrentLocation = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    CurrentRoomNumber = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    DesiredLocation = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    EventDate = table.Column<DateOnly>(type: "date", nullable: true),
                    EventReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ExtensionDays = table.Column<int>(type: "int", nullable: true),
                    MultiRoomReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    MultiRoomSupportingReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ResponderNames = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    GroupActivity = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    NewWorkLocation = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    NightsOrCheckOut = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    SleptLastNight = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    NightShift = table.Column<bool>(type: "bit", nullable: true),
                    AirTravel = table.Column<bool>(type: "bit", nullable: true),
                    Airport = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    FlightDeparture = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LodgingRequestIntakes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_LodgingRequestIntakes_LodgingRequests_LodgingRequestId",
                        column: x => x.LodgingRequestId,
                        principalTable: "LodgingRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_DisasterResponseUsers_DisasterResponseId_UserEmail",
                table: "DisasterResponseUsers",
                columns: new[] { "DisasterResponseId", "UserEmail" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LodgingRequestIntakes_LodgingRequestId",
                table: "LodgingRequestIntakes",
                column: "LodgingRequestId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "DisasterResponseUsers");

            migrationBuilder.DropTable(
                name: "LodgingRequestIntakes");

            migrationBuilder.DropColumn(
                name: "AllowClientRequests",
                table: "DisasterResponses");

            migrationBuilder.DropColumn(
                name: "AllowStaffRequests",
                table: "DisasterResponses");
        }
    }
}
