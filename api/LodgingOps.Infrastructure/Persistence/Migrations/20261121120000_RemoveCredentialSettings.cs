using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// The SMTP and IMAP usernames and passwords and the PandaDoc API key moved to the environment's Key Vault. Their rows are
    /// removed from AppSettings. The values are not copied anywhere: they are set again with scripts/Set-AppSecrets.ps1.
    /// </summary>
    [DbContext(typeof(ApplicationDbContext))]
    [Migration("20261121120000_RemoveCredentialSettings")]
    public partial class RemoveCredentialSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                "DELETE FROM [AppSettings] WHERE [Key] IN ('EmailSmtpUsername', 'EmailSmtpPassword', 'MailboxImportUsername', 'MailboxImportPassword', 'DocumentSigningApiKey');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Nothing to restore: the credentials stay in Key Vault and are not stored in the database again.
        }
    }
}
