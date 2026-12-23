# Reports

Reports are shortcut tiles that open either a **built-in screen** (computed live from the app's own data) or an embedded
**Power BI** report. Everyone signed in as staff can open the reports they are allowed to see; only an Admin can manage them.

## Using reports

- **Reports menu** — reports flagged *Show in the Reports menu* appear in the left navigation under *Reports*, in their display
  order. **Show all** (`/reports`) lists every report you may open, whether or not it is in the menu.
- **Home page** — reports flagged *Show on the Home page* appear as cards on [Home](home.md).
- **Opening a report** (`/reports/:id`) shows the built-in screen, or the Power BI report full width. A Power BI report using
  automatic sign-in may ask you to sign in to Power BI. A built-in report that also has an embed URL shows a **Power BI** button,
  which opens the embed on `/reports/:id/powerbi`.
- **Admin-only reports** are removed from the list by the API, so other roles can neither see nor open them.

## Built-in reports

| Report | Screen |
|---|---|
| Accrual Report | One row per contract version with rooms, rates plus tax per night, dates and hotel (mirrors the Power BI report) |
| Rapid Response Reservation Cumulative | One row per contract with all its versions rolled up |
| NCS Site Summary, NCS Sites, NCS Client Information | The three pages of the NCS Dashboard, each its own report |

Built-in reports are always live; they read the same data as the grids. Each screen has the standard grid features
([Data grids](data-grids.md)) where it shows a table.

## Managing reports (Admin)

**Reports** under Administration (`/admin/reports`) is a grid of every report with *Order, Display Name, Type, Power BI Embed URL,
Power BI Button, Admin Only, Show on Home, Show in Menu*. Drag a row to reorder it; the order applies to the menu, Home and *Show all*.

Add or edit a report with:

| Field | Notes |
|---|---|
| Display name | Required |
| Report type | A built-in screen, or a plain Power BI embed |
| Power BI embed URL or code | Paste the `https` URL or the whole `<iframe>` embed code; the URL is extracted. Required for a plain embed, optional for a built-in report (adds the Power BI button). Max 2000 characters |
| Tile icon | Icon shown on the card and menu (default *DataBar*) |
| Show a Power BI button | For built-in reports that have an embed URL |
| Admin only / Show on Home / Show in menu | Visibility flags |

New reports are added at the end of the order. Deleting a report removes only the tile, not any data.

API: `GET/POST /api/reports`, `PUT/DELETE /api/reports/{id}`, `PUT /api/reports/order` (writes are Admin only).
