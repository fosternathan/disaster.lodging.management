using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The SMTP host and port, the mailbox-import settings and the PandaDoc template and recipient role moved to the environment's
    /// Key Vault (see LodgingOps.Domain.Secrets.AppSecrets). Their rows are removed from AppSettings. Nothing is copied: the values
    /// are set again with scripts/Set-AppSecrets.ps1.
    /// </summary>
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261122120000_MoveConfigurationToKeyVault")]
    public partial class MoveConfigurationToKeyVault : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                "DELETE FROM [AppSettings] WHERE [Key] IN ('EmailSmtpHost', 'EmailSmtpPort', 'MailboxImportAddress', 'MailboxImportHost', 'MailboxImportPort', 'MailboxImportAuthMethod');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Nothing is restored: these values are kept in Key Vault and are not stored in the database again.
        }
    }
}
