# Azure deployment

This folder provisions the lowest-cost Azure shape that can run the existing ASP.NET API without rewriting its controllers:

- Azure Container Apps Consumption with scale-to-zero for the API.
- Azure SQL Database serverless with the Azure SQL free offer; usage beyond the free allowance is billed rather than paused.
- Azure Static Web Apps Free for the Vite frontend.
- Locally redundant Blob Storage for uploaded contract documents. The API uses its system-assigned managed identity to access blobs.
- Monitoring: a Log Analytics workspace plus one workspace-based Application Insights resource per app (see [Monitoring](#monitoring-and-logging)).

The SQL resource explicitly enables Azure SQL Database's free monthly offer
(`useFreeLimit: true`) and chooses `BillOverUsage` when the free allowance is
exhausted, so the database stays available and overage is billed. The Static Web App resource is pinned to East US 2; the other
resources use the `location` parameter.

Azure Functions can be cheaper for a low-volume API: the Consumption plan includes a monthly free grant of 1 million executions and 400,000 GB-seconds. The current API is an ASP.NET Core controller app, though, and Functions' ASP.NET Core integration does not host its full middleware and routing pipeline. Moving it there requires a Functions host adapter for the HTTP endpoints. Container Apps keeps the existing API intact and also has a monthly consumption grant. Azure SQL and Blob Storage still have their own usage limits and charges, so the whole deployment is not guaranteed to be free.

## Requirements

- Azure CLI with Bicep support (`az bicep install`).
- An Azure subscription and permission to create these resources.
- A built API image in a container registry. Use a public image to avoid registry credentials, or pass private registry credentials securely. A private Azure Container Registry adds a recurring charge.
- Azure Static Web Apps CLI (`npm install -g @azure/static-web-apps-cli`) to publish the frontend.

## Readiness

The Bicep and deployment instructions are a **dev/test starting point**, not a
production-ready launch. Sign-in is required on every environment (Microsoft or
an emailed code, see [Sign-in and users](../docs/features/sign-in-and-users.md)),
but the Test environment's test sign-in helper (`/api/test-data/sign-in`) and its
public Container Apps ingress are still open. Keep the Test environment off the
public internet, or remove the helper, before exposing real lodging or contract data.

Deployments default to the `Test` environment and seed a fresh database with
sample lodging data after applying migrations. Automatic seeding only runs when
the database has no application records; it never replaces existing data. For
Production, pass `deploymentEnvironment=Production` and
`seedSampleData=false`. The API checks the environment before seeding, so test
data cannot be seeded into a Production deployment.

Provisioning also needs an Azure subscription, a built API container image
published to a registry, and the SQL administrator password. The Azure
subscription has not been used to validate this template, and no image has
been published from this repo yet. For a syntax preflight, run
`az bicep build --file infra/main.bicep`. After signing in and creating the
resource group, use `az deployment group what-if` with the same parameters
before creating resources.

You do not need to sign in to prepare or review the templates. Sign in when you are ready to deploy:

```powershell
az login
az account set --subscription "<subscription-id-or-name>"
```

Resource names for the SQL server and Static Web App include a deterministic
suffix derived from the subscription and resource group, since both Azure
services require globally unique names. Keep Test and Production in separate
resource groups. The identity used for deployment must have permission to
create role assignments because the template grants the API managed identity
Blob Storage data access.

## GitHub Actions

The repository workflow at `.github/workflows/deploy.yml` compiles this Bicep
template before any deployment. It deploys Test after pushes to `main`; a
manual workflow run can target Test or Production. GitHub environment values,
OIDC federation, GHCR pull credentials, result artifacts, and deployment steps
are documented in [the deployment instructions](../docs/deployment.md). Add required reviewers to the Production
GitHub environment if deployments should wait for approval.

The workflow performs an initial deployment with a temporary CORS origin,
reads the provisioned Static Web App hostname, then updates the API CORS
setting before building and publishing the frontend. To validate actual Azure
quota, region availability, RBAC, and costs, sign in and run `az deployment
group what-if` with the intended production/test parameters before the first
deployment. Bicep compilation alone cannot validate subscription-level limits.

## Provision

Create a resource group, then deploy the Bicep template. Choose a globally unique lowercase `namePrefix`. Supply the API image and SQL administrator password as deployment parameters; do not commit real passwords to a `.bicepparam` file.

Build and publish the API image to a registry you control before provisioning. For example, with an already-authenticated Docker-compatible registry:

```powershell
docker build -f api/Dockerfile -t <registry>/<owner>/lodging-ops-api:latest .
docker push <registry>/<owner>/lodging-ops-api:latest
```

For a private registry, also supply `registryServer`, `registryUsername`, and `registryPassword` as deployment parameters. Container Apps stores the password as a secret. The template does not create a container registry so you can use an existing registry and avoid an extra monthly resource charge.

```powershell
$resourceGroup = "rg-lodging-ops"
$location = "eastus2"
$namePrefix = "lodge123"
$sqlPassword = Read-Host "SQL admin password" -AsSecureString
$plainPassword = [System.Net.NetworkCredential]::new("", $sqlPassword).Password

az group create --name $resourceGroup --location $location
az deployment group create `
  --name main `
  --resource-group $resourceGroup `
  --template-file infra/main.bicep `
  --parameters location=$location namePrefix=$namePrefix apiImage="<registry>/<owner>/lodging-ops-api:tag" `
    sqlAdminLogin="lodgingadmin" sqlAdminPassword=$plainPassword deploymentEnvironment="Test" seedSampleData=true
```

The first deployment uses `https://localhost` as a temporary CORS origin. After deployment, build the frontend with the API URL, deploy it, then redeploy the template with the Static Web App hostname as `frontendOrigin`.

```powershell
$apiUrl = az deployment group show -g $resourceGroup -n main --query properties.outputs.apiUrl.value -o tsv
$webName = az deployment group show -g $resourceGroup -n main --query properties.outputs.staticWebAppName.value -o tsv
$webHost = az deployment group show -g $resourceGroup -n main --query properties.outputs.staticWebAppHostname.value -o tsv
$env:VITE_API_BASE_URL = "$apiUrl/api"
$env:VITE_APPINSIGHTS_CONNECTION_STRING = az deployment group show -g $resourceGroup -n main --query properties.outputs.webAppInsightsConnectionString.value -o tsv
npm --prefix web ci
npm --prefix web run build
$token = az staticwebapp secrets list -g $resourceGroup -n $webName --query properties.apiKey -o tsv
swa deploy web/dist --deployment-token $token --env production

az deployment group create `
  --name main `
  --resource-group $resourceGroup `
  --template-file infra/main.bicep `
  --parameters location=$location namePrefix=$namePrefix apiImage="<registry>/<owner>/lodging-ops-api:tag" `
    sqlAdminLogin="lodgingadmin" sqlAdminPassword=$plainPassword frontendOrigin="https://$webHost" `
    deploymentEnvironment="Test" seedSampleData=true
```

## Monitoring and logging

Each environment (Test and Production deploy with their own `namePrefix` / resource group) gets:

| Resource | Name | What it holds |
| --- | --- | --- |
| Log Analytics workspace | `{namePrefix}-logs` | Everything below, plus Container Apps console and system logs (startup, crashes, revisions). |
| Application Insights (API) | `{namePrefix}-api-ai` | Requests, SQL and HTTP dependencies, exceptions, and all `ILogger` logs from the API (Azure Monitor OpenTelemetry distro, cloud role `lodging-ops-api`). |
| Application Insights (web) | `{namePrefix}-web-ai` | Page views per route, browser exceptions, and fetch/XHR calls to the API (cloud role `lodging-ops-web`). |

Browser calls carry W3C trace headers to the API host only, so the Application Map and end-to-end transaction view connect a page action to the API request and its SQL calls. Every resource is tagged `environment` (`Test`/`Production`) and `application: lodging-ops`; the App Insights resources also carry `component: api|web`.

Wiring:

- The API reads `APPLICATIONINSIGHTS_CONNECTION_STRING`, which the template sets on the Container App from a secret. Without it (local dev, tests) telemetry is off and nothing is sent.
- The frontend reads `VITE_APPINSIGHTS_CONNECTION_STRING` at build time. The GitHub Actions deploy job takes it from the `webAppInsightsConnectionString` output; for a manual deploy, set it before `npm run build` as shown above. It is not a secret — browser SDKs ship it to every visitor.

Retention defaults to 30 days in Test and 90 in Production (`logRetentionDays`). Test also has a 1 GB/day ingestion cap (`logDailyQuotaGb`, `-1` for none) so a noisy test run can't run up cost; the first 5 GB/month of ingestion per billing account is free, beyond that it is billed per GB.

Useful queries (Logs blade of either Application Insights resource):

```kusto
// Failed API requests in the last day
requests | where timestamp > ago(1d) and success == false | summarize count() by name, resultCode

// Business events logged by the API (create/delete/amend/send for signature)
traces | where cloud_RoleName == "lodging-ops-api" and severityLevel >= 1 | order by timestamp desc
```

## Email: sending and the import mailbox

**Sending** is over SMTP in every environment, using the SMTP host, port, username and password kept in Key Vault (`Email--SmtpHost`, `Email--SmtpPort`, `Email--SmtpUsername`, `Email--SmtpPassword`, set with `scripts/Set-AppSecrets.ps1`). The sender is the `EmailFrom` setting on the Settings page and must be an address your SMTP account is allowed to send as (on your own domain).

**Receiving** uses a Microsoft 365 **shared mailbox** (free under 50 GB, no licence) read over IMAP with OAuth2. The API signs in as its managed identity, so there is no password to store.

One-time setup per environment, run by an Exchange administrator who can also grant Entra app roles:

```powershell
./infra/Setup-ImportMailbox.ps1 -ResourceGroup <rg> -ApiAppName <namePrefix>-api `
  -MailboxName "Lodging Requests Test" -MailboxAlias lodging-test -Domain <your-domain>
```

It creates the shared mailbox (IMAP on), grants the managed identity `IMAP.AccessAsApp` on Office 365 Exchange Online, registers it in Exchange and gives it full access to that mailbox only. Use a separate mailbox for Test and Production. Then set the mailbox address and the import settings with [`scripts/Set-AppSecrets.ps1`](../scripts/Set-AppSecrets.ps1): `MailboxImport--Address`, `MailboxImport--Host` (`outlook.office365.com`), `MailboxImport--Port` (993) and `MailboxImport--AuthMethod` (`OAuth`). Turn polling on and set the interval on the Settings page (`MailboxImportEnabled`, `MailboxImportPollMinutes`). Permission changes can take up to 30 minutes. For local development set `Email:FromAddress` and `MailboxImport:Address` (user secrets or `appsettings.Development.json`); local sign-in uses your `az login` account, which needs the same mailbox access.

## Alerts and budget

Alerts email `alertEmail` (default `nathan.foster@bluegrassdevgroup.com`; pass an empty string to skip all alerts and the budget). They are created in each environment's resource group by `infra/main.bicep`.

| Kind | Alert | Fires when |
|---|---|---|
| Availability | Resource Health | Any resource in the group (SQL, API, Storage, Static Web App, Key Vault, Maps) is Unavailable or Degraded |
| Availability | API 5xx | More than 5 server errors in 15 min |
| Availability | API restarts | More than 3 container restarts in 15 min |
| Availability | SQL connection failed | More than 5 failed connections in 15 min |
| Availability | Storage availability | Blob availability below 99% over 15 min |
| Performance | API slow responses | Average response time above `apiResponseTimeThresholdMs` (3000) over 15 min |
| Performance | Slow page loads | Average browser page load above `pageLoadTimeThresholdMs` (5000) over 15 min |
| Performance | SQL high CPU | Average CPU above 80% over 15 min |
| Performance | API high memory | Working set above 85% of the 1 GiB limit over 15 min |
| Cost | Monthly budget | Actual spend reaches 80% or 100%, or forecast reaches 100%, of `monthlyBudgetUsd` ($10) |

Scale-to-zero and SQL auto-pause are normal, so "down" is detected from errors, crashes and Resource Health, not from idle metrics. Metric alerts do not fire when there is no traffic (no data). The budget only alerts; Azure cannot stop spending at a limit, and cost data lags by several hours. The static web app has no metrics of its own, so it is covered by Resource Health and the page-load alert.

## Cost and behavior

- Container Apps Consumption bills by active CPU, memory, and requests; it has monthly subscription-level free grants of 180,000 vCPU-seconds, 360,000 GiB-seconds, and 2 million HTTP requests, and supports scale-to-zero. The first request after idle can be slow while the API starts. Other workloads in the subscription consume the same grants.
- Azure SQL's free offer currently includes 100,000 vCore-seconds, 32 GB of data, and 32 GB of backup per month. It is enabled on the new database by this template. SQL also auto-pauses after 15 minutes idle; when the monthly free limit is exhausted, `BillOverUsage` keeps the database available and bills the overage (there is no hard cost cap). Set `freeLimitExhaustionBehavior` to `AutoPause` for a hard cap at the cost of the database being unavailable until the next month's allowance.
- Static Web Apps Free includes hosting and 100 GB monthly bandwidth. It has no SLA.
- Blob Storage uses hot LRS; storage and requests are billed by usage. Shared-key access is disabled (only Entra-authorised requests, such as the API's managed identity, work, so `az storage blob ... --account-key` and key-signed SAS tokens are refused; use `--auth-mode login` with a Storage Blob Data role). Deleted blobs and containers are recoverable for 14 days, which adds a small amount of billed storage.
- Log Analytics / Application Insights bill per GB ingested above the monthly free allowance; Test is capped at 1 GB/day by default.
- Azure SQL's public firewall rule permits Azure services. The SQL login is kept in the Container App secret store, but network isolation would require a private networking design with additional cost.

Check the Azure pricing calculator for the chosen region and your traffic/storage volumes before relying on a monthly estimate. Free grants are subscription-wide and may already be used by other workloads.

This design targets low-traffic development or internal evaluation. It is not
guaranteed to cost zero: Blob Storage, any consumption above the Container Apps
grant, and SQL usage beyond the free allowance (`BillOverUsage`) can incur
charges. Setting the free limit to `AutoPause` would trade availability for a
cap on SQL usage.

To remove the deployment, delete its resource group:

```powershell
az group delete --name $resourceGroup --yes --no-wait
```

## Power BI reporting user and Key Vault

Each environment gets a Key Vault (`kv-<prefix>-<suffix>`, RBAC, soft delete) for secrets shared between pipelines. The
template creates **no secret values**; they are set by hand so they never appear in code or deployment history.

The first one is `pbi-reader-password`, the password of `pbi_reader`, a read-only SQL user for the Power BI reports (repo
`arc_lodging_reports`). It has `SELECT` on the six tables the report model reads and nothing else (not `dbo.AppSettings`,
and not `dbo.AuditLog`). Azure SQL users cannot be created from Bicep, so
the deploy workflow does it ([infra/sql/create-pbi-reader.sql](sql/create-pbi-reader.sql)): it reads the password from the
vault, waits for the API's migrations, opens the SQL firewall to the runner for the step, creates or updates the user and
closes the firewall again. The reports pipeline reads the same secret to store it on the Power BI data source, so the password
is set in one place.

Access (Azure RBAC on the vault) is granted through two deployment parameters, fed from GitHub environment variables:

| Variable | Parameter | Role | Who |
|---|---|---|---|
| `KEYVAULT_READER_IDS` | `keyVaultSecretReaderPrincipalIds` | Key Vault Secrets User | The pipeline's app registration (service principal object id), shared by both repos |
| `KEYVAULT_OFFICER_IDS` | `keyVaultSecretOfficerPrincipalIds` | Key Vault Secrets Officer | People or groups who set the secret or read it to troubleshoot |

Both are JSON arrays of Entra object ids, for example `["00000000-0000-0000-0000-000000000000"]`.

First-time setup: set the two variables, deploy (this creates the vault and the access), then set the password once:

```powershell
az keyvault secret set --vault-name <vault from the keyVaultName output> --name pbi-reader-password --value "<password>"
```

then redeploy. Until the secret exists the SQL user step is skipped.

Or run [`scripts/Set-PbiReaderPassword.ps1`](../scripts/Set-PbiReaderPassword.ps1) instead, which finds the environment's vault, generates a strong password if you press Enter, and stores it without putting it on the command line (`-Environment test` or `production`; add `-ShowPassword` to print it once for the Power BI data source). It needs Key Vault Secrets Officer on the vault. Password rules: 16-128 characters from
`A-Z a-z 0-9 ! @ # % ^ * _ + = . -`. To read it while troubleshooting: `az keyvault secret show --vault-name <vault> --name pbi-reader-password --query value -o tsv`.
To rotate, set a new value and redeploy the app, then the reports.

### Application credentials

The PandaDoc and DocuSign credentials can be entered on the app's Settings page instead; a value there is used before the vault's.

The API's credentials are also kept in the vault: `Email--SmtpUsername`, `Email--SmtpPassword`, `MailboxImport--Username`,
`MailboxImport--Password`, `DocumentSigning--ApiKey` (PandaDoc), `DocuSign--Environment`, `DocuSign--IntegrationKey`, `DocuSign--UserId`, `DocuSign--AccountId` and `DocuSign--PrivateKey` (see [DocuSign](../docs/setup.md#docusign)), `LodgingApi--Key` (lets DIMS read hotels by DR, see [Integrations](../docs/features/integrations.md)), and the SQL admin login and password (`Sql--AdminUsername`,
`Sql--AdminPassword`). [`scripts/Set-AppSecrets.ps1`](../scripts/Set-AppSecrets.ps1) works on one environment at a time (`-Environment test`
or `production`):

- It stops if the environment has no Key Vault yet (the environment has not been deployed).
- It creates any missing secret with the placeholder `CHANGE-ME`, then prompts for each value. Press Enter to leave the placeholder.
- A secret that already holds a real value asks whether to keep it (the default) or replace it, so a rotated value is not reset.
- It offers to restart the API so it loads the new values. The SQL admin password is generated if you press Enter on a placeholder,
  and is shown once so it can go into the GitHub secret `SQL_ADMIN_PASSWORD`.

The API reads its credentials with its managed identity (Key Vault Secrets User, granted by this template). The API does not read
the SQL admin pair. The deploy workflow does: once the vault exists, its "Resolve SQL admin credentials" step reads them from Key
Vault and applies them to the SQL server on every run. So a rotated SQL password is set with the script and applied by the next
deploy. The GitHub variable `SQL_ADMIN_LOGIN` and secret `SQL_ADMIN_PASSWORD` are only used for the first deploy, which creates the
vault. An environment that already has a vault must have the SQL pair set with the script before its next deploy, or the deploy stops.

## Custom domain for the web app

The Static Web App keeps its default hostname. To serve it from a subdomain such as `test.lodgingops.bluegrassdevgroup.com`, pass
`staticWebAppCustomDomain` (the full name) to `main.bicep`. The template outputs `customDomainCnameTarget` (the app's default hostname).

- **DNS in Azure DNS** (a zone in this subscription): also pass `dnsZoneName` (`bluegrassdevgroup.com`) and `dnsZoneResourceGroup`.
  The template creates the CNAME record and binds the domain in one deployment.
- **DNS elsewhere** (for example at the registrar, as `bluegrassdevgroup.com` is today, since no Azure DNS zone exists in the
  subscription): first create `test.lodgingops CNAME <customDomainCnameTarget>` at that DNS host. Then deploy with
  `bindStaticWebAppCustomDomain=true`. Binding fails until the record resolves, so do not set it before the record exists.

Remember to add the origin `https://<subdomain>` to the API's CORS origins (the `frontendOrigin` deployment parameter) and to the
Entra app registration's redirect URIs (`infra/entra`) before users sign in from the subdomain.
