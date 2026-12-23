# Plan: room types as a lookup

Status: **plan only, nothing built**. Written 2026-11-25 from reading the code in this repo and in
`arc_lodging_reports`; nothing was run.

## Goal

Room types become an admin-managed lookup, added as needed to a hotel (default counts), a contract (count, rate,
daily tax) and a lodging request (rooms assigned).

## Today

Single, Double, ADA and Conference are fixed columns.

| Table | Columns, for each of the four types |
|---|---|
| `Hotels` | default room count |
| `Contracts` | count, rate, daily tax |
| `LodgingRequests` | rooms assigned |

Additional Taxes (`ContractTaxes` plus the `TaxType` lookup) is the pattern to follow.

## Target design

- **Lookup:** a `RoomType` category seeded with Single, Double, ADA and Conference. Their codes stay stable so
  documents and reports can find them.
- **`HotelRooms`:** hotel, room type, default count.
- **`ContractRooms`:** contract, room type, count, rate, optional daily tax.
- **`LodgingRequestRooms`:** request, room type, number assigned.
- A room type appears at most once per parent record.
- The new tables are the source of truth. The old columns stay and are kept updated (see below).

## Keeping the old columns updated

Power BI reads them by name, so they must stay accurate until it has moved.

- Each save of a hotel, contract or lodging request also copies the four built-in types into the old columns:
  counts, rates, daily taxes, assigned rooms and default counts.
- One shared place does the copy. Every save path goes through it, including amendments, detaching a request,
  imports and seed data.
- The copy is one direction only. A direct database edit to an old column does not flow back.
- Tests confirm the old columns match the new rows after each kind of save.
- Columns are dropped only in the last step.

## Work in this repo

### Data and migration

- Add the entities and configurations.
- The migration inserts the four lookup rows itself, so the backfill does not depend on the startup seeder.
- Backfill every record, including old contract versions. For hotel defaults, skip zeros.

### API

- Replace the fixed fields in the DTOs with lists (`rooms`, `defaultRooms`).
- Validation: at least one contract room, a rate wherever the count is above zero, no negative counts, no
  duplicate types.
- `Contract.CreateNextVersion` copies the room rows.
- Over-assignment is checked per type, on request updates and on amendments.
- Amendments take reductions by type instead of the four `RoomDelta*` fields. A type reduced to zero **keeps its
  row**, so the Cumulative report keeps its rate and cancelled count.
- Detaching a request deletes its assigned rooms.
- Update tax and total calculations (`ContractTaxes`), the "client has rooms assigned" check, the reservation
  report and the seed data.

### Web

- **Hotel form:** Add room type rows for default counts.
- **Contract, Rooms, Rates & Fees tab:** Add room type and remove buttons.
- **New contract:** choosing a hotel creates rows from its defaults and keeps rates already typed for a matching
  type. Existing contracts do not change when a hotel's defaults change.
- **Lodging request room grid:** only the types on its contract (`RoomAssignmentGrid.tsx`).
- **Amendment dialog:** current rooms and rooms to cancel come from the contract's rows.
- Add the Lookups page label; update `contractTotals.ts` and the API types.

### Contract documents

Existing merge field names stay for the four built-in types. PandaDoc templates have no fields for other types, so
block document generation for a contract that uses one until the templates support it.

## In-app reports

| Report | What changes | Risk with a new type |
|---|---|---|
| Accrual | count, rate and change columns; "Include Conference Rooms" filter | no columns of its own; totals wrong if mapped badly |
| Cumulative | original, rate and cancelled columns | missing until columns are added |
| NCS Site Summary | contracted and assigned totals, nightly cost | under-counted if only four types are summed |
| NCS Sites | contracted, assigned, available per type | no availability shown |
| NCS Client Information | "Room Type" label, room cost | shows "None" or zero cost |
| Reservation (PDF and email) | API fields, PDF columns | left off what is sent out |

- Keep current column names and IDs for the four types, so exports and saved grid layouts still work.
- Only show columns for types present in the report's data.
- Preserve existing differences: Cumulative leaves out conference rooms; NCS Sites has no conference columns but
  its average nightly rate includes conference cost.
- Before changing anything, save each report's output from fixed test data (amendments, voided versions,
  conference rooms). It must match exactly afterwards.

## Power BI (`arc_lodging_reports`)

It imports from the web app's Azure SQL database as the read-only user `pbi_reader`.

- Reads the room columns on `Contracts`, `LodgingRequests` and `Hotels` by name.
- Hard-codes the four types in rate with tax, total rooms, per-night cost, the "Room Type" label, the room change
  columns and "Include Conference Rooms".
- A new type would be missing from its costs and room totals.

Moving it:

1. Add database views here, with one row per record and room type.
2. Grant `pbi_reader` `SELECT` on them in both `infra/sql/create-pbi-reader.sql` (this repo) and
   `sql/create-reporting-user.sql` (reports repo). Deploy this before the reports change.
3. Move the model to the views, taking totals and costs from all room types. Rework visuals and measures that
   expect one column per type.
4. Compare figures with the old model before switching.

The older `.pbix` files for the Power Apps system are outside this change: the reports README says the old Lodging
Management report read SharePoint lists. Their data sources were not read directly.

## Delivery order

1. **Reports:** settle [arc_lodging_reports PR 3](https://github.com/fosternathan/arc_lodging_reports/pull/3)
   (Cumulative and NCS reports; open on 2026-11-25). It changes the same `Contract` and `LodgingRequest` model files.
2. **App:** lookup, new tables, backfill, API, screens and in-app reports for the four built-in types, with the old
   columns kept updated. New types stay switched off.
3. **App:** views and read access.
4. **Reports:** move the model to the views.
5. **App:** dynamic report columns and document handling, then enable new types.
6. **Later:** drop the old columns.

The reports README says production has not been created. If that is still true, finishing before it exists is
much easier.

## Risks

- **Concurrent edits:** a change to child rows only may not update the parent's `RowVersion`. Each save should mark
  the parent as changed, with a test for it.
- **Hidden types:** existing records must still show and save a type an admin has since hidden.
- **Missed save path:** the old columns would go stale with no error.

## Testing

- Unit tests for validation, over-assignment, amendments, totals, hotel pre-fill and the old-column copy.
- Test the migration backfill by comparing contract totals before and after.
- Update the end-to-end tests, `docs/features/contracts.md` and `docs/features/hotels.md`.
- Run the frontend, API and end-to-end tests before calling the work complete.

## Assumptions and open decisions

- **Assumed:** requested room counts ("Nbr. Rooms", staff regular and ADA, "Needs ADA room") describe need, not
  assignment, and stay as they are.
- **Open:** whether new types must print on contract documents. If so, the templates need a repeating room table or
  a text field for the extra rooms.
- **Open:** whether every new type counts toward total rooms and room nights, as conference rooms do in the Accrual
  report today.

Start from a fresh branch off `main`: `fix/lodging-request-requestor-entra-aware` had uncommitted work when this was
written.
