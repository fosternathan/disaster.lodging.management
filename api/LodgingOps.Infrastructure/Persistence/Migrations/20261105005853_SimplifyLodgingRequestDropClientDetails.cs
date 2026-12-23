using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SimplifyLodgingRequestDropClientDetails : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CheckInDate",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "CheckOutDate",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "CurrentLocation",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "LockOutDate",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "LockOutReason",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "NumberOfPets",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "NumberOfVehicles",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "PetTypes",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "RcCareCaseNumber",
                table: "LodgingRequests");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "CheckInDate",
                table: "LodgingRequests",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "CheckOutDate",
                table: "LodgingRequests",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CurrentLocation",
                table: "LodgingRequests",
                type: "nvarchar(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "LockOutDate",
                table: "LodgingRequests",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LockOutReason",
                table: "LodgingRequests",
                type: "nvarchar(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "NumberOfPets",
                table: "LodgingRequests",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "NumberOfVehicles",
                table: "LodgingRequests",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "PetTypes",
                table: "LodgingRequests",
                type: "nvarchar(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RcCareCaseNumber",
                table: "LodgingRequests",
                type: "nvarchar(255)",
                maxLength: 255,
                nullable: true);
        }
    }
}
