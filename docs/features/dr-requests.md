# DR Requests (DR User)

A **DR User** is a person who may only submit and follow lodging requests for the Disaster Responses they are assigned to (set on
the Disaster Response's *Users* tab). Their whole app is the **Lodging Requests** page at `/` plus the **Import Log** — they do not
see Clients, Hotels, Contracts or any administration screen. See [Roles and permissions](roles-and-permissions.md).

## What a DR User sees

- **Welcome message** — the *DR User Welcome Message* from [Settings](settings.md), above the grid. It can be hidden or shown,
  and is not there when the setting is blank. An Admin acting as DR User sees it too.
- **Lodging Requests grid** — every submission on the DR User's *open* assigned Disaster Responses (not only their own), newest
  first: Request Id, Disaster Response, Kind (Staff/Client), Client / Responders, Type, Status, Effective Date, Rooms, Hotel,
  Submitted By, Submitted. It has the standard [grid features](data-grids.md) and refreshes itself every 30 seconds. The eye icon opens
  a read-only details dialog showing everything that was submitted. Submissions **cannot be edited or deleted** here.
- If the user is not assigned to any open Disaster Response, a message tells them to ask an administrator.

## Submitting a request

**New Request** opens a form. The Disaster Response decides what is accepted: it must be **Open**, and *Allow Client requests* /
*Allow Staff requests* must be on for the kind chosen (see [Disaster Responses](disaster-responses.md)).

- **Client request** — pick the Head of Household from the Disaster Response's existing clients, or enter a new client's first and
  last name (plus case number, people, pets, vehicles). Types include New, Extension, Lock Out, Check Out and Room/Hotel Move. Rooms, ADA room and length of stay are captured; a new client is created with status *New*.
- **Staff request** — responder name(s) and Group / Activity are required; the number of staff rooms is the count of names entered.
  Types: New and Modification. Staff conference rooms can be requested.
- **Everything else** the form collected (location, event date and reason, extension days, multi-room reason, travel and flight
  details, and so on) is saved with the request and also written into its *Notes* so staff see the whole submission.
- The **Request Id** is generated exactly as for staff entry ([Lodging Requests](lodging-requests.md)).
- A submission starts with status **Validate** and **Include on Reservation Report** off. Staff review it in
  [Lodging Requests](lodging-requests.md), where it is edited like any other request.

Validation errors (closed Disaster Response, kind not allowed, negative counts, missing name) come back as a message naming the
problem. Submissions are rate-limited with the stricter `heavy` limit ([Architecture](../architecture.md#cross-cutting-behaviour)).

## Import Log

The mailbox import reads staff lodging request emails and creates requests (see [Settings](settings.md) and
[Logs](logs-and-history.md#import-logs)). A DR User sees only the log entries for their own Disaster Responses.

## API

`GET /api/dr-requests/disaster-responses`, `GET /api/dr-requests/clients?disasterResponseId=`, `GET /api/dr-requests[/{id}]`,
`POST /api/dr-requests`. Every call requires the DR User role (an Admin acting as DR User included) and assignment to the Disaster
Response, otherwise 403.
