using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddHiddenRecords : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "HiddenAtUtc",
                table: "LodgingRequests",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "HiddenBy",
                table: "LodgingRequests",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsHidden",
                table: "LodgingRequests",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "HiddenAtUtc",
                table: "Hotels",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "HiddenBy",
                table: "Hotels",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsHidden",
                table: "Hotels",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "HiddenAtUtc",
                table: "Contracts",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "HiddenBy",
                table: "Contracts",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsHidden",
                table: "Contracts",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "HiddenAtUtc",
                table: "Clients",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "HiddenBy",
                table: "Clients",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsHidden",
                table: "Clients",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "HiddenAtUtc",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "HiddenBy",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "IsHidden",
                table: "LodgingRequests");

            migrationBuilder.DropColumn(
                name: "HiddenAtUtc",
                table: "Hotels");

            migrationBuilder.DropColumn(
                name: "HiddenBy",
                table: "Hotels");

            migrationBuilder.DropColumn(
                name: "IsHidden",
                table: "Hotels");

            migrationBuilder.DropColumn(
                name: "HiddenAtUtc",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "HiddenBy",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "IsHidden",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "HiddenAtUtc",
                table: "Clients");

            migrationBuilder.DropColumn(
                name: "HiddenBy",
                table: "Clients");

            migrationBuilder.DropColumn(
                name: "IsHidden",
                table: "Clients");
        }
    }
}
