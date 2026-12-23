# Disaster Responses

A Disaster Response (DR) is the operation that Clients, Lodging Requests and Contracts belong to. The screen is in the
navigation for **Admins only** (`/disaster-responses`).

## Fields

| Field | Notes |
|---|---|
| Name | Required |
| DR Number | Required, positive number |
| Fiscal Year | Required, e.g. 2025 |
| Status | `Open` or `Closed`. A Closed DR makes its contracts *Archived* |
| DRO Number | **Computed**, not editable: `{DR Number}-{last two digits of Fiscal Year}`, e.g. 123 / 2025 → `123-25`. It prefixes generated [Request IDs](lodging-requests.md#request-ids) |

## The grid

Standard [data grid](data-grids.md) with the DR's name, DRO number, fiscal year and status.

- **New Disaster Response** (Admin) opens the create dialog.
- **Edit** opens the details dialog (below).
- **Delete** (Admin) asks for confirmation. A DR that still has Clients, Lodging Requests or Contracts **cannot be deleted** — the
  dialog shows the reason instead of deleting.
- **Feature flags** — per-DR switches for automated processes (for example *Import Lodging Requests*, the NCS Form import)
  are toggled from the grid row. Not every DR uses every process, and new flags need no schema change.

## The details dialog

Tabs, in edit mode:

| Tab | Contents |
|---|---|
| Details | Name, DR Number, Fiscal Year, Status |
| Clients | This DR's clients in a [data grid](data-grids.md) |
| Contracts | This DR's contracts in a data grid |
| Hotels | The hotels under contract for this DR, with their available rooms by room type (below) |
| Lodging Requests | This DR's requests in a data grid |

Each related-record grid has a **Go to** button (primary-colored, with a tooltip such as *Go to 789-25C-Smith-01*) at the start of
every row. It opens that record's own edit dialog on its screen, filtered to this DR. **Closing that dialog, or using the
*Back to Disaster Response …* breadcrumb, returns you to this dialog on the same tab.** Empty tabs show a message instead of an
empty grid. The grids export CSV like any other (`disaster-response-{id}-clients.csv`, `…-contracts.csv`, `…-hotels.csv`, `…-lodging-requests.csv`).

The **Hotels** grid shows **Available Single Rooms**, **Available Double Rooms** and **Available ADA Rooms**, each headed on two lines: the rooms on the latest
non-voided version of each of the hotel's contracts for this DR, less the rooms assigned to this DR's lodging requests at that
hotel. Cancelled, Extension and Cancellation requests are not counted. A negative number means more rooms are assigned than
are contracted. The figures are as of today: a contract whose end date has passed no longer offers rooms (nor are the rooms
assigned on it counted), and a client's rooms are free again once their check-out date has passed. The NCS Sites report does
not apply these two date rules.

Opening the dialog on a related tab from a link works too — the tab you left from is remembered in the browser history, so the
browser Back button behaves the same way.
