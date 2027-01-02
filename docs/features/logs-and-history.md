# Logs, audit history and deleted items

Admin tools for seeing what changed and who did it, and for bringing deleted records back.

## Logs (`/logs`)

One page with three tabs. **Audit Logs** and **Security Logs** are Admin only; **Import Logs** is also open to DR Users
(non-admin staff reach it from the navigation as *Import Logs*). All three are standard [grids](data-grids.md).

### Audit Logs

A field-level history of every change to an auditable record (Clients, Hotels, Contracts, Lodging Requests, Disaster Responses,
settings and so on): *Changed At, User, Change (Added/Modified/Deleted), Record Type, Record ID, Field, Old Value, New Value*, newest
first. The same data feeds the Client's *room number history*. It refreshes every 30 seconds.

### Security Logs

Sign-in and access events, newest first: *When, Event, Outcome (Success/Failure/Blocked), About, By, IP Address, Detail*.
Events recorded: sign-in code requested, sign-in succeeded/failed, signed out, test sign-in, user added/updated/removed, role
changed, invitation sent, role created/updated/deleted, **item restored**, and refused requests (access denied, unauthorized).
See [Sign-in and users](sign-in-and-users.md).

### Import Logs

One row for each email read from the import mailbox and what was done with it: *Processed, Status, Reason / Result, Disaster
Response, Email Subject, From, Request Id, Received*. Use it to find out why an emailed staff request was not created. Admins
see every entry; a DR User sees only their Disaster Responses'.

## Activity on a record

The Client, Hotel, Lodging Request, Contract and Disaster Response dialogs have an **Activity** tab: a standard
[grid](data-grids.md) of that one record's audit log entries (the newest 500), newest first: *When, Change, Field, Old Value, New
Value, User*. **Change** is a pill: Added (green), Modified (brand color) or Deleted (red). It lists changes to the record itself;
a Contract's tab is for the version that is open and does not list changes to its documents, links, taxes or attached requests.

On Clients, Hotels and Lodging Requests the tab is there for anyone who can edit the record. On Contracts and Disaster Responses it
is Admin only, like the full Audit Logs. Client, Hotel, Disaster Response, Contract
and Lodging Request dialogs also show who created and last changed the record.

## Deleted Items (`/deleted-items`, Admin)

Deleting a **Contract, Hotel, Client or Lodging Request** does not erase it: it is hidden from every screen and list, and kept so an
Admin can see and restore it. (Disaster Responses and lookup values behave differently: see their pages.)

- The grid lists *Type, Name, Deleted (date), Deleted By*, newest first, with a **Restore** button on each row.
- Restoring makes the record visible again exactly as it was. Each restore is written to the Security Log.
- A deleted **Contract cannot be restored** if a visible contract now has the same number and version; the app says so.
- Delete protection still applies when deleting (for example a Hotel on a contract) — see [Architecture](../architecture.md#business-rules).

API: `GET /api/audit-logs?take=`, `GET /api/security-logs`, `GET /api/import-log`, `GET /api/deleted-items`,
`POST /api/deleted-items/{type}/{id}/restore` (`contract`, `hotel`, `client`, `lodging-request`),
`GET /api/record-history/{type}/{id}` (`client`, `hotel`, `lodging-request`; Admin only for `contract` and `disaster-response`).
