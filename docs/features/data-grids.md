# Data grids and record navigation

Every list screen — Hotels, Clients, Lodging Requests, Contracts, Disaster Responses and the related-record tabs inside the
Disaster Response dialog — follows one standard.

## The five grid features

| Feature | How it works |
|---|---|
| **Sorting** | Click a column header; a `^` / `v` indicator shows the direction |
| **Filtering** | A text filter box under each header (not shown for badge-only columns) |
| **Resizing** | Drag the handle on the right edge of a header |
| **Show / hide columns** | A multi-select **Columns** dropdown whose button reads *"N of M columns shown"* |
| **Export** | **Export CSV** exports the currently visible columns and the filtered, sorted rows |

The Columns dropdown sits on the left and the Export button on the right of one row directly above the grid.
The row-action column (edit, delete, *Go to*) is never hideable and is not exported.

Filters that appear *above* some grids (Disaster Response, Status, Availability, …) are separate multi-select filters that narrow the
data before the grid's own column filters apply.

## Automatic refresh

Grids keep themselves current; there is no Refresh button to press.

- **Polling** — the Clients, Contracts, Disaster Responses, Hotels, Lodging Requests, DR Requests, Audit Logs and Import Log grids
  re-fetch every 30 seconds (`GRID_REFRESH_INTERVAL_MS` in `app/queryClient.ts`) while the tab is visible, and again after any save.
- **You are told when it happens** — a small *Refreshing data…* pill appears at the bottom right during a background refresh, and
  each grid shows *Last refreshed 3 minutes ago* (or *Refreshing…*) next to **Export CSV**.
- **Open records** — if someone else changes a record while you have its edit dialog open, a *This record was changed* banner appears
  at the top of the dialog (Client, Hotel, Disaster Response, Contract and Lodging Request). **Refresh details** reloads the dialog
  with the latest values; any unsaved edits in it are replaced, and the dialog returns to its first tab. Documents and links you
  add to a Contract yourself do not trigger the banner.

## Remembered layout

Each grid saves its sort order, column widths and hidden columns per user in the database (`grid:<name>` preferences), and some
screens remember their filters, so the layout follows you to another computer. **Reset Settings** clears them — see
[Admin tools](admin-tools.md#saved-preferences-and-reset-settings).

## For developers

- Use the shared [`DataTable`](../../web/src/components/DataTable.tsx) for any flat grid: pass `columns`, `data`, `getRowId`,
  `initialSorting` and `exportFileName`. It is built on TanStack Table.
- Pass `updatedAt` (react-query's `dataUpdatedAt`) and `isRefreshing` (`isFetching`) to `DataTable` for a polling query to show the
  *Last refreshed* caption; hand-rolled grids render `LastRefreshed` in the same toolbar spot.
- To add the changed-record banner to a dialog, call `useRecordChange({ live, id, onRefresh, ignore? })` in the list page, give the
  dialog `key={version}` and `notice={notice}`, and render `{notice}` at the top of its `DialogContent`.
- A grid that cannot use `DataTable` (Contracts has nested amendment rows) must hand-roll the same five features with the same
  TanStack primitives and the same toolbar markup — see `ContractsListPage.tsx`.
- Take field and column names from the legacy Power App source rather than guessing. The five features above are a deliberate
  improvement on the legacy grid, which had no resizing, column visibility or export.

## Linking between records

Records link to each other so you can follow a thread without searching:

- **Link cells** — e.g. a Client's *Disaster Response* or *Initial Request Id*, a Contract's *Hotel*.
- **Go to buttons** — at the start of each row in the Disaster Response dialog's Clients, Contracts and Lodging Requests tabs.

Following a link opens the destination screen with that record's edit dialog already open, filtered to the originating Disaster
Response where relevant, and shows a **breadcrumb** such as *Back to Disaster Response Winter Storm Relief*.

**Closing the dialog or clicking the breadcrumb returns you to where you came from.** From a Disaster Response, you return to that
dialog on the same tab you left. The browser Back button does the same. Technically, the originating history entry is stamped with the
record id and tab before navigating, and the destination receives `{ editId, disasterResponseId, fromLabel }` as router state.
