# Home dashboard KPI tiles

Every tile is counted by the API in one call, `GET /api/home/figures` (`HomeController`), and shown by `web/src/features/home/HomePage.tsx`. The browser no longer downloads every list to count them; the figures refresh every 30 seconds.
A tile shows `—` while its data is loading. Clicking a tile opens the related screen (some with a filter applied).
The tile grid shows four tiles per row.

| Tile | Calculation |
|---|---|
| Active Disaster Operations | Disaster responses with `status = Open`. |
| Active Contracts | Contracts with `availability = Active` (today is within the contract start/end dates; computed by the API). |
| Inactive Contracts | Contracts with `availability = Inactive` (outside the date range). Archived contracts are not counted. |
| Current Active Staff Rooms | Sum of `staffRoomsNeeded + staffAdaRoomsNeeded` over staff lodging requests (no client) linked to a contract with `availability = Active`, where the disaster response is Open. |
| Current Inactive Staff Rooms | Same, but the linked contract has `availability = Inactive` (outside the date range). |
| New Lodging Requests | Lodging requests with `status = New`. |
| Housed Clients | Clients with a check-in date and no check-out date. |
| Hotels | Total number of hotels. |

The calculation lives in `HomeController.GetFigures` and is unit tested in `HomeFiguresTests`. Hidden records are never counted; Archived contracts (Closed disaster responses) are counted in neither contract tile nor in the staff-room tiles.

## Deployment hygiene

Markdown docs and tests are never shipped to Test or Production:

- Frontend: only `web/dist` is deployed; CI fails the build if it contains `.md` or test files.
- API: the image publishes only `LodgingOps.Api` (the test project is not part of the publish output), and `.dockerignore` excludes `*.md` from the build context.
