# Application features

What each part of the Lodging Ops web app does. For setup and running see [Setup](../setup.md) and [Running](../running.md);
for how it is built see [Architecture](../architecture.md).

| Area | Page | Who can change data |
|---|---|---|
| [Home](home.md) | Dashboard of key figures and report shortcuts | — (read-only) |
| [Disaster Responses](disaster-responses.md) | The operation everything else belongs to | Admin |
| [Clients](clients.md) | People being housed | FullAccess, Admin |
| [Hotels](hotels.md) | Hotel directory with location search and map | FullAccess, Admin |
| [Lodging Requests](lodging-requests.md) | Room requests and their extensions / cancellations | FullAccess, Admin |
| [Contracts](contracts.md) | Hotel contracts, amendments, documents and e-signature | FullAccess, Admin (send for signature: Admin) |
| [DR Requests](dr-requests.md) | What a DR User sees: submit and follow lodging requests | DR User (submit only) |
| [Reports](reports.md) | Built-in and Power BI reports | Admin (manage) |
| [Lookups](lookups.md) | Admin-managed drop-down lists | Admin |
| [Logs and deleted items](logs-and-history.md) | Audit, security and import logs; restoring deleted records | Admin (Import Logs: DR User too) |
| [Admin tools](admin-tools.md) | Saved preferences, Reset Settings, test and training data | Everyone (preferences); Admin (test data) |
| [Settings](settings.md) | Stored application settings (welcome messages, email, DR notifications, mailbox import, PandaDoc and DocuSign sign-in and contract templates) | Admin |
| [Integrations](integrations.md) | Read-only hotels by DR for the Disaster Inventory Management System | Nobody (read-only, shared key) |
| [Users](sign-in-and-users.md#the-users-page-users-admin-only) | Who may sign in, and their role; invitations | Admin |

Cross-cutting behaviour:

- [Data grids](data-grids.md) — the sorting, filtering, resizing, column and export features every list screen shares, how grids
  refresh themselves and warn about changed records, and how
  records link to each other with a *Back* breadcrumb.
- [Sign-in and users](sign-in-and-users.md) — the sign-in page (Microsoft or an emailed code), sessions, and managing users.
- [Roles and permissions](roles-and-permissions.md) — what Admin, FullAccess, Viewer and DR User can do.
- Logo and icons — the app has its own mark, a bed under a roof, deliberately not any organization's emblem. `web/public/favicon.svg`
  is both the browser tab icon and the header logo (`web/src/app/BrandMark.tsx`); `web/public/apple-touch-icon.png` (180×180, the
  same mark without rounded corners) is the iPhone and iPad home-screen icon. Change both files together.

## How the pieces fit together

```
Disaster Response ─┬─ Clients ───────┐
                   ├─ Lodging Requests ─┬─ (Client request | Staff request)
                   └─ Contracts ────────┘    ↳ Extension / Cancellation ⇒ Contract amendment
Hotel ─────────────── Contracts (each contract is for one hotel)
```

Everything belongs to a **Disaster Response**. A **Lodging Request** asks for rooms for a Client (or, for staff, in aggregate).
A **Contract** with a **Hotel** covers one or more requests. An *Extension* or *Cancellation* request that changes an executed
contract produces a **contract amendment**.
