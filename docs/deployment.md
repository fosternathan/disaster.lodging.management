# Deployment

The app deploys to Azure from GitHub Actions. Infrastructure is defined in [`infra/main.bicep`](../infra/main.bicep); costs,
parameters and manual steps are in [`infra/README.md`](../infra/README.md).

> **Production is not ready for real lodging data yet.** Entra ID sign-in is now provisioned by the pipeline (see
> [Entra app registrations](#entra-app-registrations-terraform)), but it has not yet been verified end to end in a deployed
> environment. Verify authentication and role authorization before storing production data.

## Turning deploys on

Deploys are off until the repository variable `DEPLOY_ENABLED` is `true` (**Settings → Secrets and variables → Actions → Variables**). It must be a repository variable, not an environment one. Without it, the publish and deploy jobs are skipped, including on a manual run, and only the checks run. Before turning it on, set up the secrets and variables below and let this repository publish to its GitHub container package.

## Pipeline — `.github/workflows/deploy.yml` ("Test and deploy")

| Job | Runs on | What it does |
|---|---|---|
| `backend` | PRs, `main`, manual | `dotnet test` with coverlet coverage (TRX results) |
| `frontend` | PRs, `main`, manual | `npm ci`, `npm run lint`, `npm test --coverage` (JUnit results; fails below the coverage floors in `web/vitest.config.ts`), `npm run build` |
| `e2e` | PRs, `main`, manual | Playwright browser tests against a real stack (SQL Server service container + API in `Test` env + built frontend) |
| `iac` | PRs, `main`, manual | Compiles the Bicep template and validates the Entra Terraform (`fmt`, `validate`) |
| `publish-api` | `main`, manual | Builds and pushes the API image to GHCR (needs `iac`) |
| `deploy` | `main`, manual | Needs all of the above (incl. `e2e`); provisions Azure and deploys the frontend |

- **Pull requests** run only the four check jobs; nothing is deployed.
- **Pushes to `main`** deploy to the `test` environment.
- **Manual run** (*Actions → Test and deploy → Run workflow*) deploys `test` or `production`.
- **Test results** — the backend and frontend jobs write a totals table and the list of failed tests to the job summary,
  and upload their results as 30-day artifacts (`results-backend`, `results-frontend`, `results-e2e`, `results-iac`).
- **Deploys are serialized per environment.** The `deploy` job has a concurrency group, so a second deploy waits for the first
  instead of racing it — overlapping deployments to one resource group fail with `Workspace cannot be updated while current
  provisioning state is not Succeeded`. In-progress deploys are never cancelled, to avoid half-provisioned resources.

The deploy job creates the resource group, provisions the resources, sets the API CORS origin to the Static Web App
hostname, builds the frontend against the deployed API URL and environment theme, and deploys it to Static Web Apps.
Sample data is seeded only in Test.

## GitHub configuration

**Easiest: run [`scripts/Set-AzureTenant.ps1`](../scripts/Set-AzureTenant.ps1)** from the repo root in PowerShell 7. It does the
Azure and GitHub steps below in one go for a tenant and subscription (signs in, creates the
deploy app registration and its Owner role, adds the OIDC federated credentials, requests the Entra permission for Terraform, and
creates the GitHub environments, secrets and variables with `gh`). Re-run it when you switch tenant or subscription. It does not set
the `pbi-reader-password` secret (use [`scripts/Set-PbiReaderPassword.ps1`](../scripts/Set-PbiReaderPassword.ps1)), nor the other credentials in Key Vault (use [`scripts/Set-AppSecrets.ps1`](../scripts/Set-AppSecrets.ps1), which also covers the SQL admin login and password), and it does not edit `alertEmail` in `infra/main.bicep`.

```powershell
./scripts/Set-AzureTenant.ps1 -TenantId <tenant guid> -SubscriptionId <subscription guid>
```

Manual alternative: create GitHub Environments named `test` and `production`, each with:

- **Secrets:** `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `SQL_ADMIN_PASSWORD` (first deploy only; afterwards the SQL admin password comes from Key Vault, see [infra/README.md](../infra/README.md)), plus `GHCR_PULL_USERNAME`
  and `GHCR_PULL_TOKEN` (a GitHub Container Registry pull credential — the token needs `read:packages`).
- **Variables:** `AZURE_RESOURCE_GROUP`, `AZURE_LOCATION`, `IAC_NAME_PREFIX`, `SQL_ADMIN_LOGIN`.

Configure Azure federated credentials for GitHub OIDC for the repository and each environment subject
(for example `repo:fosternathan/disaster.lodging.management:environment:test`), and grant that identity permission to create resources and role
assignments in each resource group. Keep test and production in separate resource groups with distinct name prefixes, and add
required reviewers to the `production` environment.

## Entra app registrations (Terraform)

Sign-in uses two Entra app registrations (`lodging_ops_api` with the `access_as_user` scope, and the single-page `lodging_ops_ui`),
defined in [`infra/entra`](../infra/entra) with the `azuread` Terraform provider. The rest of the infrastructure stays in Bicep.
The deploy job runs them in this order, because the deployed web hostname is a redirect URI and the API needs the client ids:

1. Bicep (first run) creates the Static Web App and the rest of the resources.
2. `terraform apply` creates or updates the app registrations in the tenant the pipeline signs in to (`AZURE_TENANT_ID`), with the
   web hostname as the SPA redirect URI.
3. Bicep (second run) sets `AzureAd__*` on the API and the CORS origin; the frontend is built with `VITE_ENTRA_*` from the Terraform outputs.

Test and production each get their own registrations and state (`test.tfvars` adds a `_test` suffix and allows `localhost:5173`;
`production.tfvars` does not). Terraform state is kept in a small storage account the pipeline creates in each environment's resource
group (`<prefix>tf<hash>`, container `tfstate`, key `entra-<target>.tfstate`). The pipeline reads its access key at run time.
`terraform fmt`, `init -backend=false` and `validate` run in the `iac` job on every pull request.

**One-time setup per tenant** (needs a Global Administrator or Privileged Role Administrator): give the pipeline identity
(`AZURE_CLIENT_ID`) permission to manage app registrations in Microsoft Graph, then grant admin consent:

```powershell
az ad app permission add --id <AZURE_CLIENT_ID> --api 00000003-0000-0000-c000-000000000000 --api-permissions 18a4783c-866b-4cc7-a460-3d5e5662c884=Role   # Application.ReadWrite.OwnedBy
az ad app permission admin-consent --id <AZURE_CLIENT_ID>
```

`Application.ReadWrite.OwnedBy` lets the pipeline manage only the apps it created. If the first apply fails creating a service
principal with an authorization error, the identity also needs the *Cloud Application Administrator* role (or
`Application.ReadWrite.All`). To run Terraform by hand instead, `az login` to the right tenant and run
`terraform -chdir=infra/entra init -backend-config=...` and `apply -var-file=test.tfvars -var 'web_urls=["https://<web host>"]'`.

Moving to another tenant (for example production in the organization tenant) means pointing the `production` environment's
`AZURE_TENANT_ID` / subscription at it and doing the one-time setup there; the people on the Users page (and the DR users group, for
Microsoft sign-in) must be set up again for that tenant. Apps created earlier with `scripts/register-entra-apps.ps1` are not managed by Terraform: delete them, or
`terraform import` them, before the first apply.

## Requestor drop-down (Microsoft Graph)

The API lists tenant users for the Requestor drop-down as its own managed identity, which needs the `User.Read.All` and
`GroupMember.Read.All` application permissions. Until they are granted the form falls back to typed name and email fields. A
Global Administrator or Privileged Role Administrator grants them once per environment (module
`Microsoft.Graph.Applications`; permissions can take a while to take effect):

```powershell
Connect-MgGraph -Scopes 'AppRoleAssignment.ReadWrite.All', 'Application.Read.All'
$id = az containerapp show --resource-group <resource group> --name <api app> --query identity.principalId -o tsv
$graph = Get-MgServicePrincipal -Filter "appId eq '00000003-0000-0000-c000-000000000000'"
foreach ($name in 'User.Read.All', 'GroupMember.Read.All') {
  $role = $graph.AppRoles | Where-Object Value -eq $name
  New-MgServicePrincipalAppRoleAssignment -ServicePrincipalId $id -PrincipalId $id -ResourceId $graph.Id -AppRoleId $role.Id
}
```

## Azure resources

- Azure Container Apps (Consumption, scale-to-zero) — the API
- Azure SQL Database (serverless, free monthly offer, bills over usage)
- Static Web Apps (Free) — the frontend
- Blob Storage (LRS) — contract documents
- Application Insights — API and browser telemetry

Container Registry is intentionally not provisioned; the API image is published to GHCR. The SQL free offer is set to bill any
usage beyond the monthly allowance rather than pause the database. Provisioned resources can incur costs.

## Seed data in Azure

Automatic seeding is restricted to the `Test` environment and skips databases that already contain application records.
Production deployments must use `deploymentEnvironment=Production` and `seedSampleData=false`.
