# Admin tools: preferences, reset and test data

## Saved preferences and Reset Settings

The app remembers each signed-in user's layout choices in the database, so they follow the user to another computer:
**theme** (light/dark), whether the **navigation menu** is open, each **grid's** sort order, column widths and hidden columns
(`grid:<name>`), and **remembered filters** on screens that keep them (`filter:<screen>:<name>`). 

**Reset Settings** (`/reset-settings`, open to every signed-in role, including DR Users) lists every saved setting by a friendly name
and value, with a **Reset** button per row and a **Reset all** (asks for confirmation). Resetting returns the defaults. Only your own
preferences are ever listed or changed.

Limits: keys use letters, digits and `: . _ -` (max 100 characters); a value must be valid JSON up to 20,000 characters; 200
preferences per user.

API: `GET /api/me/preferences`, `PUT/DELETE /api/me/preferences/{key}`, `DELETE /api/me/preferences`.

## Test and Training Data (Admin, Development and Test environments only)

**Test and Training Data** (`/test-data`) appears in the navigation only when the API is running in Development or Test; every
other environment answers 404 as if it did not exist.

| Action | Result |
|---|---|
| **Reset to test data** | Deletes all Disaster Responses, Hotels, Clients, Contracts, Lodging Requests and the audit log, then loads the full sample set (3 Disaster Responses, one Closed; 3 Hotels; Clients in every status; Contracts in every status including an amended one; Lodging Requests of every type). Map coordinates are not looked up |
| **Reset to training data** | Same deletion, then creates 1–50 empty Disaster Responses numbered `99#-{fiscal year}` (for example `991-27`) for trainees to fill in |

Users and roles are never removed. In Test, an automated end-to-end helper can start a session for a sample user without the
emailed code when the `TestSignIn__Key` is configured; it is off otherwise. See [Running](../running.md#resetting-data-from-the-app-admin-local-and-test-only).

API: `GET /api/test-data`, `POST /api/test-data/test`, `POST /api/test-data/training`, `POST /api/test-data/sign-in`.
