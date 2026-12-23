---
name: grid-standard
description: Use when adding a new data grid/list screen, auditing an existing grid, or touching a grid's toolbar (export, column visibility) in the Lodging Ops web app — defines the required feature set and the toolbar pattern every grid must follow.
---

# Grid standard

Every data grid in this app (Hotels, Clients, Lodging Requests, Contracts, Disaster Responses, and any future list screen) must support five features:

1. **Sorting** — click a column header to sort; shows a `^`/`v` indicator.
2. **Filtering** — a per-column text filter input under the header.
3. **Resizing** — a drag handle on the right edge of each header cell.
4. **Column show/hide** — a multi-select Dropdown (not a `<details>`/`Checkbox` list), labeled "Columns", with its button text reading `"{N} of {M} columns shown"`.
5. **Export** — a "Export CSV" button that exports the currently visible columns and (filtered/sorted) rows.

## Toolbar layout

The Columns dropdown and the Export button sit together in one row, right above the grid:

```tsx
<div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
  <Dropdown multiselect placeholder="Columns" selectedOptions={visibleColumnIds} value={`${visibleColumnIds.length} of ${hideableColumns.length} columns shown`} onOptionSelect={...} style={{ minWidth: 220 }}>
    {hideableColumns.map((column) => <Option key={column.id} value={column.id} text={label}>{label}</Option>)}
  </Dropdown>
  <Button appearance="secondary" icon={<ArrowDownloadRegular />} onClick={exportCsv}>Export CSV</Button>
</div>
```

Columns dropdown on the left, Export button right-aligned via `justify-content: space-between` on the shared row — not two stacked, independently left-aligned elements.

## Auto-refresh

A grid backed by a list query must poll (`refetchInterval: GRID_REFRESH_INTERVAL_MS`) and show when it last refreshed: pass `updatedAt={dataUpdatedAt}` and `isRefreshing={isFetching}` to `DataTable` (or render `LastRefreshed` beside Export CSV in a hand-rolled grid). The global *Refreshing data…* pill is automatic for any polling query. An edit dialog opened from the grid must use `useRecordChange` so the user is warned, with a Refresh action, when the record changes underneath them.

## How to implement it

**Default: use the shared `DataTable` component** (`web/src/components/DataTable.tsx`). It already implements all five features via TanStack Table (`@tanstack/react-table`) and the toolbar above. Pass `columns`, `data`, `getRowId`, `initialSorting`, `exportFileName`. This covers every flat (non-hierarchical) grid — Hotels, Clients, Lodging Requests, Disaster Responses.

**When a grid can't use `DataTable` directly** (e.g. Contracts, which renders Contract rows with nested Amendment child rows — a shape `DataTable` doesn't support), it must still hand-roll the same five features using the same TanStack Table primitives (`useReactTable`, `getCoreRowModel`, `getSortedRowModel`, `getFilteredRowModel`, `columnResizeMode: 'onChange'`, `enableColumnResizing: true`) and the exact toolbar markup above — see `ContractsListPage.tsx` for the reference implementation. Do not fall back to a lesser pattern (no per-column filter, a `<details>` disclosure for column visibility, a left-aligned/standalone Export button) just because the grid is hierarchical.

## Using the legacy Power App as a reference — and where the web app should exceed it

The authoritative legacy source is `C:\source\lodging-canvas-app\prod-src\*.pa.yaml` (one file per screen). Use it for the real field/column set and labels (`FieldDisplayName`, `FieldName` on each `ModernDataGridColumn`) when building or auditing a grid's columns — don't guess column names.

Power Apps' `ModernDataGrid` control (what the legacy screens use) natively supports sorting and a global `Searchable` text search, but **does not** support per-user column resizing, column show/hide, or CSV export without extensive custom Power Fx. Mimic the legacy app's screen layout, field set, and business rules — but the five grid features above are a deliberate improvement over the legacy app's native grid capability, not something to strip back to match it. When in doubt, prefer the more capable web behavior.

## Verifying a change

After touching a grid's toolbar or feature set, confirm in the running app (not just `tsc --noEmit`):
- the Columns dropdown opens, shows every hideable column, and toggling one actually hides/shows that column and updates the "N of M" count
- the Export button is visually right-aligned opposite the Columns dropdown
- sorting, per-column filtering, and column resizing still work after the change
