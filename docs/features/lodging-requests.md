# Lodging Requests

A request for hotel rooms (`/lodging-requests`). A request is either for an individual **Client**, or a **Staff** request managed in
aggregate by the Disaster Response (no client, identified by a *VCN Number* when it arrives through the Volunteer Connection import).

## Request IDs

Every request gets a unique, generated Request ID, the same way regardless of how it was created:

| Kind | Format | Example |
|---|---|---|
| Client | `{DRO Number}C-{LastName}-{NN}` | `123-25C-Smith-01` |
| Staff | `{DRO Number}-{NNNN}` | `123-25-0002` |
| Cancellation / Extension | `{original Request ID}-A{n}` | `123-25-0002-A1`, `123-25C-Smith-01-A2` |

The numeric suffix continues from the highest existing one for that prefix. The DRO number comes from the
[Disaster Response](disaster-responses.md). The `-A{n}` number counts per original request: each one starts at `-A1`.

On the **New Lodging Request** screen the ID is generated as soon as the Disaster Response (and, for a client request, the Client) is
chosen. The user can overwrite it; an edited ID stays as typed and a **Generate Id** link appears beside it that discards the edit and
generates the next available ID again. When **editing** a request the ID is always editable (a **Reset Id** link restores the saved ID);
an ID must be unique and at most 50 characters.

**Include On Res. Report?** starts checked and is re-set only when the Status changes (checked for New, cleared otherwise); the user can
override it in between. **Room Request Notes** is a rich-text (WYSIWYG) field stored as sanitized HTML.

## Action types and statuses

- **Action type:** New, Check In, Check Out, Extension, Lock Out, Modification, Cancellation, Room/Hotel Move. Shown as colored badges.
- **Status:** New, In Progress, Completed, Cancelled.

## The grid

A standard [data grid](data-grids.md) with Request Id, requestor (client name, or the staff request number), Type, Status, Request Date
and more. Filters above the grid: **Status**, **Action type** and **Disaster Response** (each multi-select with *Select all* /
*Clear all*). Arriving from a Client's *Initial Request Id* link or a Disaster Response pre-filters the grid and opens the request.

## Creating a request — New Lodging Request

1. Choose the **Requestor Type**: *Client* or *Staff*.
2. Pick the Disaster Response and, for a client request, the Client (or enter the VCN Number for staff).
3. Enter the [requestor](#requestor), effective (start) date, regular and ADA rooms needed, and the [stay](#end-date-and-length-of-stay).
4. Save. The Request ID is generated automatically.

## End Date and Length of Stay

Enter an **End Date** and **Length of Stay (nights)** is filled in from the **Effective Date**. Typing the nights instead moves
the end date. An end date on or before the start is flagged and does not change the nights. Only the start date and the nights
are saved; the end date shown is worked out from them. A DR user's request form has the same pair, as *Lodging start date* and
*Lodging end date*, for new and room / hotel move client requests.

A new request imported from a staff lodging request email takes its **Effective Date** from the email's *Start Date* (the day the
email arrived if there is none) and its nights from *Start Date* to *End Date* (1 if either is missing).

## Requestor

**Requestor** (a name) and **Requestor Email** default to the signed-in user. The requestor need not be a user of the system.

| Signed in with | Requestor | Requestor Email |
|---|---|---|
| Email code | Text field (optional) | Text field (required) |
| Microsoft (Entra ID) | Drop-down of enabled tenant users, narrowed by the **Requestor Groups** [setting](settings.md) | Shown from the chosen person, not editable |

The email is a `mailto:` link. If the tenant list cannot be loaded, both become text fields. The list is only served to Admin and
Full Access users who signed in with Microsoft. A DR user's submission records the name on their form (defaulted from their
account) and their signed-in email.

## Cancel or Extend

A request can be cancelled or extended **as many times as needed**. Each time is limited to the rooms left after the earlier
cancellations and extensions, and using the action on an amendment row works on its original request. Neither action changes the
original request's status. The **Cancel or Extend** action is offered while rooms are left:

- **Extension** — extend the stay and/or reduce rooms. An optional *New End Date* must be after the current end date, which is
  the latest end of the request and its earlier extensions. It **cannot add rooms**; create a new [Contract](contracts.md) for that.
- **Cancellation** — cancel some or all rooms (*Rooms to Cancel*: Single / Double / ADA).
- **Staff requests** have *Rooms*, *ADA Rooms* and *Conference Rooms to Cancel*, each limited to the number needed on the
  request. Conference rooms needed are entered on the request (*Nbr. Conf. Rooms*) and are not part of *Nbr. Rooms*.
- A **Change Description** is required.

This creates a new linked request and, when a contract is affected, a [contract amendment](contracts.md#amendments).

## Editing a request

The edit dialog has tabs **General**, **Contracts**, **Hotels** and [**Activity**](logs-and-history.md#activity-on-a-record); Contracts and Hotels are grids (with a *Go to contract* / *Go to hotel* link on each row) of the contract versions the request is covered by and the
hotels assigned to it. **Delete** removes a request immediately; the API refuses if it is still tied to a Client or on a Contract.

Following *Go to contract*, *Go to hotel* or *Go to Client* shows a breadcrumb on the target screen; the breadcrumb (or the browser Back button) reopens the same request on the tab it was left from. Unsaved edits in the dialog are not kept.
