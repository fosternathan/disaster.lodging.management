# Architecture

A local-first rewrite of the Lodging Operations Power Apps Canvas App: SQL Server + an ASP.NET Core API + a React
(Fluent UI v9) single-page app. Scope of the current build is the core entities — Disaster Response, Client, Hotel,
versioned Contract and Lodging Request — plus field-level audit history and Request ID generation. Reports (built-in Accrual, Cumulative and NCS
screens plus embedded Power BI) are built — see [Reports](features/reports.md). NCS Site Submission is not built yet.

## Project layout

```
api/
  LodgingOps.Domain          entities and enums — no dependencies
  LodgingOps.Application     DTOs, mapping, interfaces (ICurrentUserService, IRequestIdGenerator,
                             ILodgingRequestService, IDocumentStorageService, IGeocodingService)
  LodgingOps.Infrastructure  EF Core DbContext + migrations, service implementations
  LodgingOps.Api             controllers, Program.cs, telemetry — hosted in Azure Container Apps
  LodgingOps.Tests           xUnit tests (in-memory database)
  LodgingOps.Tests.SqlServer xUnit tests against a real SQL Server container (Testcontainers; needs Docker)
web/
  src/app                    shell, routing, theme, React Query client, telemetry
  src/auth                   dev-stub role switcher and RoleGate
  src/api                    typed API client, DTO types, display labels
  src/components             shared UI (DataTable, EntityLink, PageHeader, HotelsMap, …)
  src/features/<entity>      one folder per entity: API hooks, list page, form dialog
infra/                       Bicep template for Azure
docs/                        this documentation
scripts/                     developer and deployment tooling:
                             verify-setup.mjs        developer machine check (task verify)
                             setup-maps-key.mjs      copies the Azure Maps key to user-secrets and .env (task setup:maps)
                             Set-AzureTenant.ps1     one-time Azure + GitHub setup for a tenant or subscription
                             Set-PbiReaderPassword.ps1  sets the pbi-reader-password Key Vault secret
                             Set-AppSecrets.ps1      sets the environment's credentials in Key Vault (email, PandaDoc, DocuSign, SQL admin)
Taskfile.yml                 developer commands (see setup.md)
```

## Data model

| Entity | Notes |
|---|---|
| `DisasterResponse` | Name, DR number, fiscal year, status (Open/Closed), per-DR feature flags. The DRO number is computed, not stored |
| `Client` | Belongs to a Disaster Response; status `New → Assigned → CheckedIn → CheckedOut`, or `LockedOut` |
| `Hotel` | Address, geocoded coordinates, contact, pet policy, sourcing defaults |
| `Contract` | One row per **version**. `ContractId` is the stable identifier; `Version` 0 is the original |
| `ContractAmendment` | Created by an Extension or Cancellation request; `AmendmentId` is `{ContractId}-A{Sequence}` |
| `ContractDocument`, `ContractLink` | Files and named URLs attached to a contract |
| `ContractTemplate` | A signing tool's template that contract documents are created from: what it is used for and its field mapping |
| `LodgingRequest` | Room request for a Client, or an aggregate **Staff** request when there is no client |
| `AuditLogEntry` | Field-level change history for every auditable entity |

Enums (see `LodgingOps.Domain/Enums/Enums.cs`): `ClientStatus`, `LodgingRequestActionType`, `LodgingRequestStatus`,
`ContractStatus` (e-signature lifecycle), `ContractAvailability` (date-derived Active/Inactive/Archived), `ReservationType`,
`CancellationPolicy`, `PaymentMethod`, `PetType`, `AppRole`.

## Business rules

- **Request ID generation** — Client requests: `{DroNumber}C-{LastName}-{NN}` (e.g. `123-25C-Smith-01`); Staff requests:
  `{DroNumber}-{NNNN}`. The sequence is the true `MAX()` over matching IDs, hardened versus the legacy Power Fx, which used a
  single sorted row.
- **DRO number** — `{DrNumber}-{two-digit fiscal year}` (123 / 2025 → `123-25`). Computed from its inputs so it can never drift.
- **Contract versions and amendments** — an amendment is a new row in `Contracts` with the same `ContractId` and the next
  `Version`, plus a `ChangeDescription`. Extensions and Cancellations can reduce room counts; adding rooms requires a new
  Contract. See [Contracts](features/contracts.md).
- **Contract availability** — Active, Inactive or Archived, derived from the contract's date range and whether its Disaster
  Response is closed. This is separate from the signed status.
- **Field-level audit log** — `ApplicationDbContext.SaveChangesAsync` records every changed field of every `AuditableEntity` into
  `AuditLog` (entity, field, old/new value, who, when). The legacy app had no audit trail.
- **Delete protection** — a Disaster Response with Clients, Lodging Requests or Contracts cannot be deleted; a Hotel on a
  Contract, a Client with Lodging Requests, and a Contract with Lodging Requests are likewise refused with a message.
  Only Disaster Response deletion asks for confirmation in the UI.
- **Roles** — Admin / FullAccess / Viewer. See [Roles and permissions](features/roles-and-permissions.md).

## Cross-cutting behaviour

- **Navigation between records.** Related records link to each other (`EntityLink`, and the *Go to* buttons inside dialogs).
  The destination opens its edit dialog and shows a breadcrumb ("Back to …"). Closing the dialog or using the breadcrumb returns
  to the originating screen — and, from a Disaster Response, to the same tab. See [Data grids](features/data-grids.md).
- **Document storage** — local disk (`App_Data`) in development, Azure Blob Storage when `Storage:Provider=AzureBlob`.
- **Credentials** — the SMTP and IMAP usernames and passwords live in the environment's Key Vault, not in
  the `AppSettings` table. The API loads them at startup with its managed identity (`KeyVaultSecretLoader`); locally they come
  from user-secrets. A credential that is still `CHANGE-ME` counts as not set. Any secret setting stored in the database is
  encrypted with `ISecretProtector` (ASP.NET Core Data Protection, `enc:v1:…`), masked in the API and the audit log. Those are the PandaDoc API
  key and the DocuSign private key, which admins enter on the Settings page; a signing credential left blank there is read from Key Vault. The key ring is kept outside the
  database: the private `dataprotection` blob container in Azure, `App_Data/keys` locally.
- **Authorization** — every endpoint needs a signed-in user with a role (the fallback policy). Writes declare
  `[Authorize(Policy = Policies.CanEdit)]` (Admin or FullAccess) and administration screens `[Authorize(Policy = Policies.Admin)]`
  (`Auth/Policies.cs`). The policies are decided from `ICurrentUserService`, so an Admin acting as another role (the role override)
  is held to that role. The DR User role is denied everywhere except `[AllowDrUser]` endpoints (`DrUserAccessFilter`). A test fails
  if a write action has no policy.
- **The database behind an interface** — controllers and services outside Infrastructure take `IApplicationDbContext` (in `Application/Abstractions`:
  every table, `SaveChangesAsync`, `Entry`, `ChangeTracker`), not the concrete EF context; `ApplicationDbContext` implements it and DI hands out the
  same scoped instance. `DbContextDependencyTests` fails if a class takes the concrete context again (only `TestDataController`, which drives the
  seeders, is exempt). Add a table in both the context and the interface; the same test checks they match.
- **Controllers stay thin** — `ContractsController` only authorizes, calls a service and maps the result. The rules live in
  `LodgingOps.Api/Services`: `ContractWriter` (create, edit, attach requests, shared validation and mapping), `ContractAmendmentService`,
  `ContractDocumentService` and `ReservationReportService`. A service returns an `Outcome<T>` (a value, a created value, or a `Failure`
  such as BadRequest/NotFound/Conflict) with no HTTP types; `ToActionResult()` / `ToFailureResult()` turn it into the response. Follow this
  when a controller grows past a few hundred lines.
- **Cheap polling** — the big list endpoints (Clients, Hotels, Disaster Responses, Contracts, Lodging Requests) and `GET /api/home/figures` carry an
  `ETag` (`[ETag]`); a poll that sends it back in `If-None-Match` gets an empty 304 when nothing changed. The database is still read; this saves the
  transfer. Paging and `updatedSince` are the next step once a list grows past a few thousand rows.
- **Concurrent edits** — Clients, Hotels, Disaster Responses, Contracts and Lodging Requests have a `RowVersion` column. The API sends
  it with each record, the edit sends it back, and a save over a record someone else changed answers 409 ("Someone else changed this
  record…"); `ConcurrencyTokens` applies it. A request with no version (an older browser) still saves. The grids' *This record was
  changed* banner is the early warning; the row version is the protection.
- **Rate limiting** — every request is limited per signed-in user per minute (`RateLimiting:RequestsPerMinute`, default 600), and
  uploads, the reservation-report email and DR submissions have a stricter `heavy` limit (`RateLimiting:HeavyRequestsPerMinute`,
  default 30). Over the limit the API answers 429. `/healthz` is exempt.
- **Input limits** — DR submissions are validated against length and range limits (`DrInputLimits`), so oversized input gets a
  400 with the field named instead of a database error.
- **Sign-in** — every environment shows the sign-in page ([Sign-in and users](features/sign-in-and-users.md)): Microsoft (Entra ID)
  and a six-digit code emailed to a user. The API issues sessions for the emailed code (`EmailSignInService`, `UserSessions`,
  `EmailSignInCodes`); `SessionAuthenticationHandler` reads the session token, and Entra ID bearer tokens are read when configured.
  Both end in the same role claim. Microsoft sign-in is on when the `ENTRA_SIGNIN_ENABLED` GitHub environment variable is `true`;
  otherwise the web build disables that option.
- **Users and roles** — the `AppUsers` table is the only source of staff roles (`AppUser`, `AppRole`), managed on the Users page.
  Migration `AddUsersAndEmailSignIn` moved the former Administrators list onto it and removed the Admins, EditGroup and ReadOnlyGroup
  settings. The DR users group (`DrUsersGroup`) still applies to Microsoft sign-in only.
- **Bootstrap admin** — `Auth:BootstrapAdminEmail` (set from the `BOOTSTRAP_ADMIN_EMAIL` GitHub environment variable) is made an active
  Admin user on every start; blank keeps the built-in address.
- **Geocoding** — hotel addresses and the hotel location search use Azure Maps (Search geocoding) through the API.
- **Telemetry** — Application Insights for both the API and the browser when a connection string is configured.
- **Current user** — `ICurrentUserService` (`ClaimsCurrentUserService`) reads the user and role from the authenticated claims for
  both sign-in methods. The development header auth was removed.

## API surface

REST under `/api`. Swagger is at `/swagger` in Development; the table groups every controller by purpose.

| Area | Routes |
|---|---|
| Core records | `clients`, `hotels`, `lodging-requests`, `contracts` (incl. signing, reservation report, duplicate and signed dates), `disaster-responses` (incl. archive, archive-delete and import), `record-history` |
| DR User | `dr-requests` |
| Welcome message | `welcome-message` |
| Reference data | `lookups`, `directory`, `maps` |
| Reports | `reports` |
| Administration | `settings`, `users`, `roles`, `deleted-items`, `test-data` (Development/Test only) |
| Logs | `audit-logs`, `security-logs`, `import-log` |
| Session | `auth`, `me`, `me/preferences` |
| E-signature | `signing` (`providers`, `values`, `templates`, `templates/{id}`, `templates/{id}/fields`, `documents`), `contract-templates`, `contracts/{id}/signing-*` |

Swagger is at `/swagger` in
Development. Reads are open to every role; writes require FullAccess or Admin (Admin only where stated in
[Roles and permissions](features/roles-and-permissions.md)).
