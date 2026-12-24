# Home

The landing page (`/`). It summarizes the current state of operations and links into the other screens.

## Welcome message

A formatted message sits above the key figures, with a button to hide or show it; it opens expanded each time. Admins edit
*Welcome Message* on [Settings](settings.md); clearing all its text hides it. DR Users have their own message on
[their page](dr-requests.md). `GET /api/welcome-message` returns the message for the caller's role (any signed-in user).

## Key figures

Each tile is clickable and opens the matching screen, which shows a *Back to Home* breadcrumb.

| Tile | Counts | Opens |
|---|---|---|
| Active Disaster Operations | Disaster Responses that are Open | Disaster Responses |
| Active Contracts | Contracts whose availability is *Active* | Contracts, pre-filtered to Active |
| Inactive Contracts | Contracts whose availability is *Inactive* | Contracts, pre-filtered to Inactive |
| New Lodging Requests | Requests with status *New* | Lodging Requests |
| Housed Clients | Clients with a check-in date and no check-out date | Clients |
| Hotels | All hotels | Hotels |

Contract *availability* is derived from dates and the Disaster Response — see [Contracts](contracts.md#availability-vs-signed-status).

## Reports

Cards for the reports an Admin flagged *Show on the Home page*. Each opens the
report — see [Reports](reports.md).
