# Lookups

**Lookups** (`/lookups`, Admin) manages the lists that drive the app's drop-downs. Everyone can read the active values; only an
Admin can see hidden ones or change them.

| Lookup | Used for |
|---|---|
| Pet Type | Clients |
| Payment Method | Contracts (and which billing fields show) |
| Cancellation Policy | Contracts |
| Reservation Type | Contracts and reservation reports |
| Request Type | Lodging Requests |
| Lodging Request Status | Lodging Requests |
| State | Hotel addresses (US states and territories, seeded in every environment) |
| Tax Type | Contract taxes, including additional taxes |

The grid shows *Lookup, Name, Code, Sort Order, Status* (plus options such as *card* or *requires a description* where a list has
them) with the standard [grid features](data-grids.md).

- **Add** a value to any list. Its **Code** is fixed at creation — records store the code (Pet Type and Tax Type store the row
  Id) — while the **Name**, order and visibility can be changed any time.
- **Delete** only *hides* the value from new selections; existing records keep resolving it, so nothing breaks. A hidden value can
  be made active again by editing it.
- **Values the app's logic depends on** (for example the built-in request statuses and types) can be renamed but not hidden; the
  API answers 409 *"The app depends on …"*.
- Defaults are seeded at startup and never overwrite existing rows (`LookupSeeder`).

API: `GET /api/lookups[?includeInactive=true]`, `POST /api/lookups`, `PUT/DELETE /api/lookups/{id}`.
