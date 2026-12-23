# Hotels

The hotel directory, with a location search and a map (`/hotels`).

## Finding hotels near a location

1. Enter an address, city, state or ZIP in **Search by address, city, state, or zip**.
2. Choose a **Radius** (default 25 miles).
3. Search. The API geocodes the text through Azure Maps and the grid is limited to hotels within the radius, with a
   **Distance** column and the hotels plotted on the map.

A search for just a state or country matches the whole region instead of a point-and-radius, so it does not miss cities near the
region's edge. If nothing is found you get *Couldn't find that location. Try a different address, city, state, or zip code.*
Clear the search to see every hotel again.

The **Pets Allowed** and **Not Allowed** checkboxes narrow the list (both are on by default). A hotel's address is geocoded when
it is saved so it can appear on the map.

## The grid

A standard [data grid](data-grids.md): Name, City, State, Available Single / Double / ADA Rooms, Zip Code, Contact Name / Email / Phone, Pets Allowed and, during a
location search, Distance. **New Hotel** (FullAccess / Admin) creates one. **Delete** removes the hotel immediately (no confirmation
prompt); if the hotel is on a contract the API refuses and an error is shown.

The three **Available … Rooms** columns add up, across the **open** Disaster Responses, the rooms on the latest non-voided
version of each of the hotel's contracts less the rooms assigned to lodging requests at that hotel (Cancelled, Extension and
Cancellation requests are not counted). A negative number means more rooms are assigned than are contracted. The figures are
as of today: ended contracts are left out, and a client's rooms are free again once their check-out date has passed.

## The hotel dialog

| Tab | Contents |
|---|---|
| General | Name, Address Line 1 / 2, City, State, Zip, Contact Name / Email / Phone, pets allowed, Notes |
| Sourcing Defaults | Default Single / Double / ADA room counts, Payment Method and Cancellation Policy. Used as starting values when you source this hotel for a request or contract |
| Contracts | The contracts held with this hotel |

Opening a hotel from a contract's *Hotel* cell shows a *Back to Contracts* breadcrumb.
