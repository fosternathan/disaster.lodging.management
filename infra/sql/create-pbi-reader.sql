-- Read-only database user for the Power BI reports. Run in LodgingOpsDb (not master) as the SQL admin.
-- Idempotent: creates the user, or resets its password, then (re)applies the grants. Run by the deploy workflow;
-- the password is passed in as the sqlcmd variable PBI_PASSWORD and is never stored in this repo.
--
-- Deliberately NOT db_datareader: dbo.AppSettings holds secrets (PandaDoc API key, SMTP password) and dbo.AuditLog
-- holds change history. The report model needs only the six tables below.
-- Keep in step with arc_lodging_reports/sql/create-reporting-user.sql.

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'pbi_reader')
    CREATE USER pbi_reader WITH PASSWORD = '$(PBI_PASSWORD)';
ELSE
    ALTER USER pbi_reader WITH PASSWORD = '$(PBI_PASSWORD)';

GRANT SELECT ON dbo.DisasterResponses TO pbi_reader;
GRANT SELECT ON dbo.Hotels            TO pbi_reader;
GRANT SELECT ON dbo.Clients           TO pbi_reader;
GRANT SELECT ON dbo.Contracts         TO pbi_reader;
GRANT SELECT ON dbo.ContractTaxes     TO pbi_reader;
GRANT SELECT ON dbo.LodgingRequests   TO pbi_reader;
