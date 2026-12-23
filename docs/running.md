# Running and testing

Assumes you have completed [Developer setup](setup.md).

## Run everything in Docker (recommended)

```bash
task stack:start     # SQL Server + API + frontend, waits until healthy
task stack:stop      # stop everything; the SQL data volume is kept
```

| Service | URL |
|---|---|
| Frontend | <http://localhost:5173> |
| API | <http://localhost:8080/api> |
| Swagger | <http://localhost:8080/swagger> |
| SQL Server | `localhost,1433` (user `sa`, password from `MSSQL_SA_PASSWORD`) |

The API applies EF Core migrations on startup in this setup. The first start builds the images and takes a few minutes.

To also delete the local database, run `docker compose down -v` instead of `task stack:stop`.

### Run as a test environment with sample data

```bash
docker compose -f docker-compose.yml -f docker-compose.test.yml up --build
```

This runs the API in the `Test` environment with `Database:SeedSampleData=true`. Migrations are applied and sample
data is seeded **only when the database has no application records** — existing data is never overwritten.

## Run the API and frontend directly (hot reload)

Useful when you are changing code. Only SQL Server runs in Docker:

Once, from the repository root, give the API its database connection and allowed origin (use your `MSSQL_SA_PASSWORD` if you changed it):

```powershell
dotnet user-secrets set "ConnectionStrings:LodgingOpsDb" "Server=localhost,1433;Database=LodgingOpsDb;User Id=sa;Password=LodgingOpsLocal!2026;TrustServerCertificate=True;Encrypt=False" --project api/LodgingOps.Api
dotnet user-secrets set "Cors:AllowedOrigins:0" "http://localhost:5173" --project api/LodgingOps.Api
dotnet user-secrets set "Database:ApplyMigrationsOnStartup" "true" --project api/LodgingOps.Api
dotnet dev-certs https --trust
```

`task db:start`, `task api:start` and `task web:start` run the three pieces, each with its logs in the terminal.

```bash
docker compose up -d sqlserver

# API  (from api/LodgingOps.Api) — https://localhost:7133, Swagger at /swagger
dotnet run --launch-profile https

# Frontend (from web) — http://localhost:5173
npm run dev
```

`web/.env` already points the frontend at `https://localhost:7133/api`. The API allows the frontend's origin through `Cors:AllowedOrigins`.

**Azure Maps (geocoding + map tiles):** `task setup` runs `task setup:maps`, which (after `az login`) reads the key from the Maps account deployed by `infra/main.bicep` and stores it as the `AzureMaps:SubscriptionKey` user-secret and `AZURE_MAPS_KEY` in the git-ignored root `.env` (used by docker compose). Without a key, hotels still save but are not geocoded and the map has no tiles. Re-run `task setup:maps` once the account exists; use `task setup:maps -- <resource-group>` for a non-default resource group.

## Seed data

```bash
# From api/LodgingOps.Api, with SQL Server up and migrations applied:
dotnet run -- seed
```

Clears the feature tables and repopulates comprehensive sample data. It is safe to re-run whenever you want a clean,
fully populated local database — after a schema change or to demo a feature. The sample data covers:

- three Disaster Responses (one Closed, to exercise Archived contracts);
- three hotels;
- clients in every `ClientStatus`;
- contract versions in every `ContractStatus` and `ContractAvailability`, including an amended version with a room-count change;
- Lodging Requests of every action type, for both Client and Staff requests.

### Resetting data from the app (Admin, local and Test only)

**Administration → Test and Training Data** (left menu, Admin only) lets an Admin reset the database without the command line. The card only appears
when the API runs in the `Development` (local) or `Test` environment; in any other environment the endpoints
(`/api/test-data`) return 404. Each action asks for confirmation and **permanently deletes all existing data first**
(including the audit log):

- **Reset to test data** — loads the same full sample data set as `dotnet run -- seed` (hotel map coordinates are not looked up).
- **Reset to training data** — creates the number of empty Disaster Responses you choose (1–50), numbered `99#-{fiscal year}`
  (`991-27`, `992-27`, …). The fiscal year runs July–June and is named for the year it ends, so July 2026 – June 2027 is FY 2027.

## Roles in local development

Sign in on the sign-in page with the email of an active user. Locally there is usually no mail server, so the six-digit code is
written to the API console (`Development sign-in code for ...`); enter it to finish signing in. The bootstrap administrator
(`nathan.foster@bluegrassdevgroup.com`) and the sample users (`fullaccess@`, `viewer@`, `dr.user@` at `example.org`) are present after the
test data is loaded. Admins can act as a lower role with the **Test role switcher** in the header. See
[Sign-in and users](features/sign-in-and-users.md) and [Roles and permissions](features/roles-and-permissions.md).

## Tests

```bash
task validate            # all backend + frontend tests, in parallel
task validate:backend    # xUnit  — api/LodgingOps.Tests
task validate:frontend   # Vitest — web/src/**/*.test.tsx
task validate:e2e        # Playwright — web/e2e (needs the stack running; see below)
```

### End-to-end tests (Playwright)

`web/e2e` holds browser tests (currently Settings and Audit Logs). They run against a **running** web app + API, so start
them first (`task stack:start`, or the API + `npm run dev`), then:

```bash
cd web
npx playwright install chromium        # once
npm run test:e2e                       # defaults: web http://localhost:5173, API https://localhost:7133/api
E2E_BASE_URL=http://localhost:5173 E2E_API_URL=http://localhost:8080/api npm run test:e2e   # docker stack
```

The tests edit the `EmailFrom` / `DRResEmailTo` settings and restore them afterwards. CI runs the same suite in the
`e2e` job against a throwaway database.


### Running a subset of the unit tests

Run a subset while developing:

```bash
# Frontend (from web): a folder, a file, or tests matching a name
npx vitest run src/features/disaster-responses
npx vitest run src/features/disaster-responses/DisasterResponseFormDialog.test.tsx -t "delete"

# Backend: filter by class or test name
dotnet test api/LodgingOps.Tests -c Release --filter "FullyQualifiedName~RequestIdGeneratorTests"
```

Before pushing, the same checks CI runs should pass locally:

```bash
task validate
npm run build --prefix web     # type-checks ALL files incl. tests (tsc -b) + Vite build
```

Notes:

- `npx tsc --noEmit` in `web/` checks nothing (the root `tsconfig.json` only has project references) and Vitest does not
  type-check — use `npm run build --prefix web` as the type-check.
- Backend tests use the in-memory `TestDbContextFactory`, so they do not need SQL Server running.
- `api/LodgingOps.Tests.SqlServer` starts its own throwaway SQL Server container (Testcontainers), so it needs Docker running but touches none of your databases:
  `dotnet test api/LodgingOps.Tests.SqlServer -c Release`. It checks the migrations match the model, row-version conflicts and SQL translation. CI runs it as its own job.
- CI posts test totals and any failed tests to each job's summary and uploads the results as a 30-day artifact.
  See [Deployment](deployment.md).
