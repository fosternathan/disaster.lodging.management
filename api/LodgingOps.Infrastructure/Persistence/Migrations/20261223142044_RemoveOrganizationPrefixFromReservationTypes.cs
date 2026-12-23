using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RemoveOrganizationPrefixFromReservationTypes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Reservation type codes and their built-in names lose the organization prefix. A name an admin has changed is kept.
            migrationBuilder.Sql("UPDATE Contracts SET ReservationType = 'Client' WHERE ReservationType = 'ArcClient';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'Client' WHERE Category = 'ReservationType' AND Code = 'ArcClient' AND Name = 'ARC Client';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'Client' WHERE Category = 'ReservationType' AND Code = 'ArcClient';");
            migrationBuilder.Sql("UPDATE Contracts SET ReservationType = 'Ftap' WHERE ReservationType = 'ArcFtap';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'FTAP' WHERE Category = 'ReservationType' AND Code = 'ArcFtap' AND Name = 'ARC FTAP';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'Ftap' WHERE Category = 'ReservationType' AND Code = 'ArcFtap';");
            migrationBuilder.Sql("UPDATE Contracts SET ReservationType = 'Staff' WHERE ReservationType = 'ArcStaff';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'Staff' WHERE Category = 'ReservationType' AND Code = 'ArcStaff' AND Name = 'ARC Staff';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'Staff' WHERE Category = 'ReservationType' AND Code = 'ArcStaff';");
            migrationBuilder.Sql("UPDATE Contracts SET ReservationType = 'Oc' WHERE ReservationType = 'ArcOc';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'OC' WHERE Category = 'ReservationType' AND Code = 'ArcOc' AND Name = 'ARC OC';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'Oc' WHERE Category = 'ReservationType' AND Code = 'ArcOc';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Reservation type codes and their built-in names get the organization prefix back. A name an admin has changed is kept.
            migrationBuilder.Sql("UPDATE Contracts SET ReservationType = 'ArcClient' WHERE ReservationType = 'Client';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'ARC Client' WHERE Category = 'ReservationType' AND Code = 'Client' AND Name = 'Client';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'ArcClient' WHERE Category = 'ReservationType' AND Code = 'Client';");
            migrationBuilder.Sql("UPDATE Contracts SET ReservationType = 'ArcFtap' WHERE ReservationType = 'Ftap';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'ARC FTAP' WHERE Category = 'ReservationType' AND Code = 'Ftap' AND Name = 'FTAP';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'ArcFtap' WHERE Category = 'ReservationType' AND Code = 'Ftap';");
            migrationBuilder.Sql("UPDATE Contracts SET ReservationType = 'ArcStaff' WHERE ReservationType = 'Staff';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'ARC Staff' WHERE Category = 'ReservationType' AND Code = 'Staff' AND Name = 'Staff';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'ArcStaff' WHERE Category = 'ReservationType' AND Code = 'Staff';");
            migrationBuilder.Sql("UPDATE Contracts SET ReservationType = 'ArcOc' WHERE ReservationType = 'Oc';");
            migrationBuilder.Sql("UPDATE LookupValues SET Name = 'ARC OC' WHERE Category = 'ReservationType' AND Code = 'Oc' AND Name = 'OC';");
            migrationBuilder.Sql("UPDATE LookupValues SET Code = 'ArcOc' WHERE Category = 'ReservationType' AND Code = 'Oc';");
        }
    }
}
