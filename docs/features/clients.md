# Clients

The people being housed under a Disaster Response (`/clients`).

## Status lifecycle

`New` → `Assigned` → `CheckedIn` → `CheckedOut`, or `LockedOut` (with a lockout date and reason).

## The grid

A standard [data grid](data-grids.md) with these columns: Name, Status, Room Nbr., Disaster Response, Nbr. Rooms, Length Of Stay,
Pets Allowed, Flags, Initial Request Id.

- **Filters** above the grid: Disaster Response (multi-select, all selected by default) and Status, each with *Select all* /
  *Clear all*. Arriving from a Disaster Response pre-filters to that DR.
- The **Disaster Response** cell links to that Disaster Response (Admins) and the **Initial Request Id** cell links to the
  Lodging Request, each with a *Back* breadcrumb.
- The **Flags** column shows badges for *ADA* room and pets.
- **New Client** (FullAccess / Admin) opens the create dialog. **Delete** removes the client immediately (there is no confirmation
  prompt); if the client still has Lodging Requests the API refuses and an error is shown.

## The client dialog

| Tab | Contents |
|---|---|
| Details | Disaster Response, First / Last Name, Status, Number of People / Vehicles / Pets, Pet Types, Current Location, RC Care Case Number, Needs ADA Room, Length of Stay (days), Number of Rooms, Room #, Check-In / Check-Out Date, Lockout Date and Reason, Notes |
| Lodging Requests | The client's requests |

Viewers get a read-only details view instead of the edit form.
