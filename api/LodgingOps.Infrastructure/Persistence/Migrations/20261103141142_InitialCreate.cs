using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InitialCreate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AuditLog",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    EntityName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    EntityId = table.Column<int>(type: "int", nullable: false),
                    FieldName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    OldValue = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    NewValue = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ChangeType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ChangedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ChangedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AuditLog", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "DisasterResponses",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    DrNumber = table.Column<int>(type: "int", nullable: false),
                    FiscalYear = table.Column<int>(type: "int", nullable: false),
                    DroNumber = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DisasterResponses", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Hotels",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Name = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    AddressLine1 = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    AddressLine2 = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    City = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    StateCode = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: true),
                    ZipCode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    ContactName = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    ContactPhone = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    ContactEmail = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    ArePetsAllowed = table.Column<bool>(type: "bit", nullable: false),
                    Notes = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    DefaultSingleRoomCount = table.Column<int>(type: "int", nullable: false),
                    DefaultDoubleRoomCount = table.Column<int>(type: "int", nullable: false),
                    DefaultAdaRoomCount = table.Column<int>(type: "int", nullable: false),
                    DefaultPaymentMethod = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    DefaultCancellationPolicy = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Hotels", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "Clients",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    DisasterResponseId = table.Column<int>(type: "int", nullable: false),
                    FirstName = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    LastName = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Notes = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CheckInDate = table.Column<DateOnly>(type: "date", nullable: true),
                    CheckOutDate = table.Column<DateOnly>(type: "date", nullable: true),
                    LockoutDate = table.Column<DateOnly>(type: "date", nullable: true),
                    LockoutReason = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    RoomNumber = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    NumberOfPeople = table.Column<int>(type: "int", nullable: false),
                    NumberOfVehicles = table.Column<int>(type: "int", nullable: false),
                    NumberOfPets = table.Column<int>(type: "int", nullable: false),
                    PetTypes = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    CurrentLocation = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    RcCareCaseNumber = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    NeedsAdaRoom = table.Column<bool>(type: "bit", nullable: false),
                    LengthOfStayDays = table.Column<int>(type: "int", nullable: false),
                    NumberOfRooms = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Clients", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Clients_DisasterResponses_DisasterResponseId",
                        column: x => x.DisasterResponseId,
                        principalTable: "DisasterResponses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "DisasterResponseFeatureFlags",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    DisasterResponseId = table.Column<int>(type: "int", nullable: false),
                    FeatureKey = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    IsEnabled = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_DisasterResponseFeatureFlags", x => x.Id);
                    table.ForeignKey(
                        name: "FK_DisasterResponseFeatureFlags_DisasterResponses_DisasterResponseId",
                        column: x => x.DisasterResponseId,
                        principalTable: "DisasterResponses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "Contracts",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ContractNumber = table.Column<int>(type: "int", nullable: false),
                    DisasterResponseId = table.Column<int>(type: "int", nullable: false),
                    HotelId = table.Column<int>(type: "int", nullable: false),
                    ReservationType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    StartDate = table.Column<DateOnly>(type: "date", nullable: false),
                    EndDate = table.Column<DateOnly>(type: "date", nullable: false),
                    SingleRoomCount = table.Column<int>(type: "int", nullable: false),
                    DoubleRoomCount = table.Column<int>(type: "int", nullable: false),
                    AdaRoomCount = table.Column<int>(type: "int", nullable: false),
                    ConferenceRoomCount = table.Column<int>(type: "int", nullable: false),
                    SingleRoomRate = table.Column<decimal>(type: "decimal(10,2)", nullable: false),
                    DoubleRoomRate = table.Column<decimal>(type: "decimal(10,2)", nullable: false),
                    AdaRoomRate = table.Column<decimal>(type: "decimal(10,2)", nullable: false),
                    ConferenceRoomRate = table.Column<decimal>(type: "decimal(10,2)", nullable: false),
                    CancellationPolicy = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    PaymentMethod = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    CardLastFour = table.Column<string>(type: "nvarchar(4)", maxLength: 4, nullable: true),
                    CardFundedAmount = table.Column<decimal>(type: "decimal(10,2)", nullable: true),
                    DailyPetFee = table.Column<decimal>(type: "decimal(10,2)", nullable: false),
                    OneTimePetFee = table.Column<decimal>(type: "decimal(10,2)", nullable: false),
                    DailyParkingFee = table.Column<decimal>(type: "decimal(10,2)", nullable: false),
                    ArePetsAllowed = table.Column<bool>(type: "bit", nullable: false),
                    DailyTaxRate = table.Column<decimal>(type: "decimal(6,4)", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    EnvelopeId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    SignedDocumentPath = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ErrorMessage = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Notes = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Contracts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Contracts_DisasterResponses_DisasterResponseId",
                        column: x => x.DisasterResponseId,
                        principalTable: "DisasterResponses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Contracts_Hotels_HotelId",
                        column: x => x.HotelId,
                        principalTable: "Hotels",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LodgingRequests",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    RequestId = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    DisasterResponseId = table.Column<int>(type: "int", nullable: false),
                    ClientId = table.Column<int>(type: "int", nullable: true),
                    RequestorEmail = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    RequestDate = table.Column<DateOnly>(type: "date", nullable: false),
                    ActionType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Notes = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    HotelId = table.Column<int>(type: "int", nullable: true),
                    ContractId = table.Column<int>(type: "int", nullable: true),
                    NumberSingleRoomsAssigned = table.Column<int>(type: "int", nullable: false),
                    NumberDoubleRoomsAssigned = table.Column<int>(type: "int", nullable: false),
                    NumberAdaRoomsAssigned = table.Column<int>(type: "int", nullable: false),
                    NumberOfPeople = table.Column<int>(type: "int", nullable: false),
                    NumberOfVehicles = table.Column<int>(type: "int", nullable: false),
                    NumberOfPets = table.Column<int>(type: "int", nullable: false),
                    PetTypes = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    NeedsAdaRoom = table.Column<bool>(type: "bit", nullable: false),
                    CurrentLocation = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    RcCareCaseNumber = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    CheckInDate = table.Column<DateOnly>(type: "date", nullable: true),
                    CheckOutDate = table.Column<DateOnly>(type: "date", nullable: true),
                    LockOutDate = table.Column<DateOnly>(type: "date", nullable: true),
                    LockOutReason = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    LengthOfStayDays = table.Column<int>(type: "int", nullable: false),
                    StaffRequestNumber = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    StaffRoomsNeeded = table.Column<int>(type: "int", nullable: false),
                    StaffAdaRoomsNeeded = table.Column<int>(type: "int", nullable: false),
                    IncludeOnReservationReport = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LodgingRequests", x => x.Id);
                    table.ForeignKey(
                        name: "FK_LodgingRequests_Clients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "Clients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LodgingRequests_Contracts_ContractId",
                        column: x => x.ContractId,
                        principalTable: "Contracts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LodgingRequests_DisasterResponses_DisasterResponseId",
                        column: x => x.DisasterResponseId,
                        principalTable: "DisasterResponses",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LodgingRequests_Hotels_HotelId",
                        column: x => x.HotelId,
                        principalTable: "Hotels",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ContractAmendments",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ContractId = table.Column<int>(type: "int", nullable: false),
                    Sequence = table.Column<int>(type: "int", nullable: false),
                    AmendmentId = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    LodgingRequestId = table.Column<int>(type: "int", nullable: false),
                    ChangeDescription = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    EnvelopeId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    SignedDocumentPath = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ErrorMessage = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ContractAmendments", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ContractAmendments_Contracts_ContractId",
                        column: x => x.ContractId,
                        principalTable: "Contracts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_ContractAmendments_LodgingRequests_LodgingRequestId",
                        column: x => x.LodgingRequestId,
                        principalTable: "LodgingRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AuditLog_EntityName_EntityId",
                table: "AuditLog",
                columns: new[] { "EntityName", "EntityId" });

            migrationBuilder.CreateIndex(
                name: "IX_Clients_DisasterResponseId_LastName",
                table: "Clients",
                columns: new[] { "DisasterResponseId", "LastName" });

            migrationBuilder.CreateIndex(
                name: "IX_ContractAmendments_AmendmentId",
                table: "ContractAmendments",
                column: "AmendmentId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ContractAmendments_ContractId_Sequence",
                table: "ContractAmendments",
                columns: new[] { "ContractId", "Sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ContractAmendments_LodgingRequestId",
                table: "ContractAmendments",
                column: "LodgingRequestId");

            migrationBuilder.CreateIndex(
                name: "IX_Contracts_ContractNumber",
                table: "Contracts",
                column: "ContractNumber",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Contracts_DisasterResponseId",
                table: "Contracts",
                column: "DisasterResponseId");

            migrationBuilder.CreateIndex(
                name: "IX_Contracts_HotelId",
                table: "Contracts",
                column: "HotelId");

            migrationBuilder.CreateIndex(
                name: "IX_DisasterResponseFeatureFlags_DisasterResponseId_FeatureKey",
                table: "DisasterResponseFeatureFlags",
                columns: new[] { "DisasterResponseId", "FeatureKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_DisasterResponses_DroNumber",
                table: "DisasterResponses",
                column: "DroNumber",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Hotels_Name",
                table: "Hotels",
                column: "Name");

            migrationBuilder.CreateIndex(
                name: "IX_LodgingRequests_ClientId",
                table: "LodgingRequests",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_LodgingRequests_ContractId",
                table: "LodgingRequests",
                column: "ContractId");

            migrationBuilder.CreateIndex(
                name: "IX_LodgingRequests_DisasterResponseId_Status",
                table: "LodgingRequests",
                columns: new[] { "DisasterResponseId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_LodgingRequests_HotelId",
                table: "LodgingRequests",
                column: "HotelId");

            migrationBuilder.CreateIndex(
                name: "IX_LodgingRequests_RequestId",
                table: "LodgingRequests",
                column: "RequestId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AuditLog");

            migrationBuilder.DropTable(
                name: "ContractAmendments");

            migrationBuilder.DropTable(
                name: "DisasterResponseFeatureFlags");

            migrationBuilder.DropTable(
                name: "LodgingRequests");

            migrationBuilder.DropTable(
                name: "Clients");

            migrationBuilder.DropTable(
                name: "Contracts");

            migrationBuilder.DropTable(
                name: "DisasterResponses");

            migrationBuilder.DropTable(
                name: "Hotels");
        }
    }
}
