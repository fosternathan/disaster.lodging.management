using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LodgingOps.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddContractTemplates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ContractTemplates",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    Provider = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    TemplateId = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    TemplateName = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    UsedFor = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    FieldMapping = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    ModifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ModifiedBy = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ContractTemplates", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ContractTemplates_Provider",
                table: "ContractTemplates",
                column: "Provider");

            // Each tool had one contract and one amendment template in the settings, sharing a field mapping. They become rows here (the
            // name is not known until the template is next chosen, so the id stands in), and the old settings are removed.
            void Move(string provider, string templateKey, string usedFor, string mappingKey) => migrationBuilder.Sql($"""
                INSERT INTO [ContractTemplates] ([Provider], [TemplateId], [TemplateName], [UsedFor], [FieldMapping], [CreatedAtUtc], [CreatedBy], [ModifiedAtUtc], [ModifiedBy])
                SELECT N'{provider}', LEFT(LTRIM(RTRIM(t.[Value])), 200), LEFT(LTRIM(RTRIM(t.[Value])), 200), N'{usedFor}',
                    ISNULL((SELECT m.[Value] FROM [AppSettings] m WHERE m.[Key] = N'{mappingKey}'), N''), SYSUTCDATETIME(), N'system', SYSUTCDATETIME(), N'system'
                FROM [AppSettings] t WHERE t.[Key] = N'{templateKey}' AND LTRIM(RTRIM(t.[Value])) <> N'';
                """);
            Move("PandaDoc", "DocumentSigningContractTemplateId", "New", "PandaDocFieldMapping");
            Move("PandaDoc", "DocumentSigningAmendmentTemplateId", "Amendment", "PandaDocFieldMapping");
            Move("DocuSign", "DocuSignContractTemplateId", "New", "DocuSignFieldMapping");
            Move("DocuSign", "DocuSignAmendmentTemplateId", "Amendment", "DocuSignFieldMapping");
            migrationBuilder.Sql("DELETE FROM [AppSettings] WHERE [Key] IN ('DocumentSigningContractTemplateId', 'DocumentSigningAmendmentTemplateId', 'PandaDocFieldMapping', 'DocuSignContractTemplateId', 'DocuSignAmendmentTemplateId', 'DocuSignFieldMapping');");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The settings hold one template of each kind, so the first is kept. Any others, and descriptions, are lost.
            void Restore(string provider, string key, string usedFor, string column) => migrationBuilder.Sql($"""
                INSERT INTO [AppSettings] ([Key], [Value], [CreatedAtUtc], [CreatedBy], [ModifiedAtUtc], [ModifiedBy])
                SELECT TOP 1 N'{key}', [{column}], SYSUTCDATETIME(), N'system', SYSUTCDATETIME(), N'system'
                FROM [ContractTemplates] WHERE [Provider] = N'{provider}' AND [UsedFor] = N'{usedFor}' ORDER BY [Id];
                """);
            Restore("PandaDoc", "DocumentSigningContractTemplateId", "New", "TemplateId");
            Restore("PandaDoc", "DocumentSigningAmendmentTemplateId", "Amendment", "TemplateId");
            Restore("PandaDoc", "PandaDocFieldMapping", "New", "FieldMapping");
            Restore("DocuSign", "DocuSignContractTemplateId", "New", "TemplateId");
            Restore("DocuSign", "DocuSignAmendmentTemplateId", "Amendment", "TemplateId");
            Restore("DocuSign", "DocuSignFieldMapping", "New", "FieldMapping");

            migrationBuilder.DropTable(
                name: "ContractTemplates");
        }
    }
}
