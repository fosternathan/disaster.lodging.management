# Developer setup

How to get a machine ready to build, run and test Lodging Ops. For starting the app
afterwards see [Running](running.md).

## Prerequisites

**Only [Task](https://taskfile.dev) must be installed by hand.** `task setup` installs the rest if they are missing.

| Tool | Version | Installed by |
|---|---|---|
| [Task](https://taskfile.dev) | 3.x | **You — a global, machine-wide install** (below). It is what runs `task setup`, so it cannot install itself |
| [.NET SDK](https://dotnet.microsoft.com/download) | 10+ | `task setup` — builds and tests the API |
| [Node.js](https://nodejs.org) | 20+ (LTS) | `task setup` — builds and tests the frontend (CI uses 22) |
| [Docker Desktop](https://www.docker.com/products/docker-desktop) | Compose v2 | `task setup` — runs SQL Server (and, optionally, the API and frontend). No native SQL Server / LocalDB is needed |

`task setup` only installs what is missing or too old; tools you already have are left alone.
It uses **winget** on Windows and **Homebrew** on macOS. On Linux it tells you what to install and stops —
install .NET 10, Node.js 20+ and Docker Engine + Compose v2 with your package manager. You can install the tools
yourself instead if you prefer; `task verify` checks the result either way.

### Installing Task (global)

Task is a single binary installed once per machine, not through `npm` or `dotnet`:

| OS | Command |
|---|---|
| Windows | `winget install Task.Task` |
| macOS | `brew install go-task` |
| Linux / other | <https://taskfile.dev/installation> |

Confirm with `task --version`.

> **Windows: "task is not recognized" right after installing.** The installer adds Task
> to your `PATH`, but programs that were already running keep their old copy of it. That
> includes VS Code — a new terminal *inside* an already-open VS Code still has the old
> `PATH`. Fully quit and reopen VS Code (or sign out of Windows and back in).
> To fix the current terminal without restarting, run:
>
> ```powershell
> $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
> ```

Task is the one prerequisite that `task verify` cannot check for you, because you need it
to run `task verify`.

## First-time setup

From the repository root:

```bash
task setup
```

`task setup` will:

1. Install the .NET 10 SDK, Node.js and Docker Desktop if any is missing (`task tools`; skipped per tool when already installed).
2. Run `task verify` (stops with a fix hint if something is wrong, e.g. Docker is not running).
3. Create `web/.env` from [`web/.env.example`](../web/.env.example) if it does not exist.
4. `npm ci --prefix web` — install frontend dependencies.
5. `dotnet restore api/LodgingOps.slnx` — restore backend packages.
6. `docker compose pull sqlserver` — download the SQL Server image.
7. `task setup:maps` — fetch the Azure Maps key into .NET user-secrets and `.env` (see below). Best-effort: skipped with a hint if Azure CLI is missing or you are not signed in.

Then start the app with `task stack:start` (see [Running](running.md)).

**If setup just installed a tool, it stops and asks you to re-run it.** A freshly installed tool is not on the `PATH` of
the terminal that installed it, so open a **new terminal** (on Windows, quit and reopen VS Code) and run `task setup`
again — the tools are now skipped and the project steps run. Docker Desktop may also need a restart or WSL 2 enabled
on first install, and has to be started once (accepting its terms) before the Docker engine is available.
Docker Desktop and the Windows installers may show an administrator prompt.

Run just the tool installation with `task tools`.

## Verifying your setup

```bash
task verify
```

Checks Node 20+, npm, .NET 10, the Docker CLI, that the Docker engine is running, Docker Compose v2,
that `web/node_modules` is installed and that `web/.env` exists. Missing tools fail the check (`✗`);
a missing `node_modules` or `.env` is only a warning (`!`) that `task setup` fixes.
The checks live in [`scripts/verify-setup.mjs`](../scripts/verify-setup.mjs) and run the same on
Windows, macOS and Linux.

## Azure Maps key

Geocoding and map tiles need an Azure Maps key. `task setup:maps` ([`scripts/setup-maps-key.mjs`](../scripts/setup-maps-key.mjs))
reads the primary key from the Maps account in the test resource group (default `rg-lodging-ops-test`, or pass a
resource group name, or set `AZURE_MAPS_RESOURCE_GROUP`). It stores the key in .NET user-secrets (`AzureMaps:SubscriptionKey`)
and in `AZURE_MAPS_KEY` in the root `.env` (git-ignored) for Docker Compose. Run `az login` first. If anything is missing
it prints why and exits without failing setup; re-run it later once the key is available.

## Local email and signing credentials

Locally the API reads the same credentials it reads from Key Vault in Azure, from .NET user-secrets (run these from the repo root):

```powershell
dotnet user-secrets set "Email:SmtpUsername" "<username>" --project api/LodgingOps.Api
dotnet user-secrets set "Email:SmtpPassword" "<password>" --project api/LodgingOps.Api
dotnet user-secrets set "MailboxImport:Username" "<username>" --project api/LodgingOps.Api
dotnet user-secrets set "MailboxImport:Password" "<password>" --project api/LodgingOps.Api
dotnet user-secrets set "DocumentSigning:ApiKey" "<pandadoc api key>" --project api/LodgingOps.Api
```

The SMTP and mailbox-import settings are not on the Settings page either: they are kept in Key Vault (see [infra/README.md](../infra/README.md)), and locally they are set the same way under their `Email:` and `MailboxImport:` keys. The PandaDoc and DocuSign credentials can be entered on the Settings page instead, where they win over these. Which signing tool is used, and each tool's templates, are also on the [Settings](features/settings.md) page.

### DocuSign

The API signs in to DocuSign as one user with [JWT Grant](https://developers.docusign.com/platform/auth/jwt-get-token/). Once per environment:

1. In DocuSign **Apps and Keys**, create an app. Note its **integration key**, the **user ID** of the user it will act as, and the **API account ID**. Generate an **RSA key pair** and save the private key as a `.pem` file outside the repository.
2. Add any redirect URI to the app (for example `https://www.docusign.com`), then, signed in as that user, open this once and accept:
   `https://account-d.docusign.com/oauth/auth?response_type=code&scope=signature%20impersonation&client_id=<integration key>&redirect_uri=<redirect uri>`
   (use `account.docusign.com` for production).
3. Enter the credentials under **Signing Provider** on the [Settings](features/settings.md) page, pasting the whole private key. Or keep them out of the database: in Azure, run [`scripts/Set-AppSecrets.ps1`](../scripts/Set-AppSecrets.ps1), which asks for the path of the `.pem` file; locally:

```powershell
dotnet user-secrets set "DocuSign:Environment" "Demo" --project api/LodgingOps.Api
dotnet user-secrets set "DocuSign:IntegrationKey" "<integration key>" --project api/LodgingOps.Api
dotnet user-secrets set "DocuSign:UserId" "<user id>" --project api/LodgingOps.Api
dotnet user-secrets set "DocuSign:PrivateKey" (Get-Content <path to key.pem> -Raw) --project api/LodgingOps.Api
```

`DocuSign:Environment` is `Demo` (the default) or `Production`. `DocuSign:AccountId` is optional: without it the user's default account is used.
`GET /api/signing/providers` lists what is still missing for each tool.

## Task reference

Run `task` with no arguments to list everything.

| Command | What it does |
|---|---|
| `task setup` | Developer setup (above) — installs missing tools, then project dependencies |
| `task tools` | Install only the missing prerequisite tools (.NET 10, Node.js, Docker Desktop) |
| `task verify` | Verify developer setup |
| `task setup:maps` | Fetch the Azure Maps key into user-secrets and `.env` (needs `az login`) |
| `task stack:start` | Start SQL Server, the API and the frontend in Docker and wait until healthy |
| `task stack:stop` | Stop everything (the SQL data volume is kept) |
| `task validate` | Run all backend and frontend tests in parallel |
| `task validate:backend` | Backend tests only (`dotnet test api/LodgingOps.slnx -c Release`) |
| `task validate:frontend` | Frontend tests only (`npm test --prefix web`) |

## Configuration

### Frontend — `web/.env`

Created by `task setup`; git-ignored, so each developer has their own.

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | API base URL the frontend calls. Default `https://localhost:7133/api` (API run with `dotnet run`). The Docker stack overrides this to `http://localhost:8080/api` |
| `VITE_APP_ENVIRONMENT` | `Test` (blue brand color) or `Production` (teal). Shown on the Settings page |
| `VITE_APPINSIGHTS_CONNECTION_STRING` | Optional. Enables browser telemetry to Application Insights |

### Backend

The Docker stack sets these for you ([`docker-compose.yml`](../docker-compose.yml)). Override the local SQL
password with the `MSSQL_SA_PASSWORD` environment variable (default `LodgingOpsLocal!2026`).

| Setting | Purpose |
|---|---|
| `ConnectionStrings:LodgingOpsDb` | SQL Server connection string |
| `Cors:AllowedOrigins` | Origins allowed to call the API (the frontend URL) |
| `Database:ApplyMigrationsOnStartup` | Apply EF Core migrations when the API starts |
| `Database:SeedSampleData` | Seed sample data on first start — honoured only in the `Test` environment |
| `Storage:Provider` | `AzureBlob` for Azure Blob Storage; anything else stores contract documents on local disk (`App_Data`) |
| `APPLICATIONINSIGHTS_CONNECTION_STRING` | Optional. Enables API telemetry |

## Troubleshooting

| Symptom | Fix |
|---|---|
| `task` is not recognized | See the Windows note above |
| `Docker is running` fails in `task verify` | Start Docker Desktop and wait for it to say it is running |
| `npm ci` fails with `EPERM` on Windows | Stop the Vite dev server first — `npm ci` deletes `node_modules` |
| API build fails because `bin/Debug` is locked | The API is running locally. Build and test with `-c Release` (the Task commands already do) |
