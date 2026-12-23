# Roles and permissions

Four roles. A person's role is set on the [Users](sign-in-and-users.md#the-users-page-users-admin-only) page (or, for Microsoft
sign-in, by the DR users group, see below).

| Role | Can do |
|---|---|
| **Viewer** | Read all operational data. No create, edit or delete buttons are shown |
| **FullAccess** | Everything a Viewer can, plus create, edit and delete Clients, Hotels, Contracts (and amendments, documents, links) and Lodging Requests |
| **Admin** | Everything FullAccess can, plus: create, edit and delete Disaster Responses and toggle their feature flags; send contracts for signature; manage **Users**; see the Disaster Responses, Settings and Users pages |
| **DR User** | Submit-only. Raises lodging requests and sees submissions for the Disaster Responses they are assigned to, and nothing else |

The Disaster Responses, Settings and Users entries are hidden from the navigation for non-Admins, and those pages show an
*Admin access required* message if reached directly. The API enforces the same rules (403 Forbidden) regardless of what the UI shows.

## Who gets which role

- **Anyone who signs in** (Microsoft or emailed code) must be on the **Users** page as an active user. Their role is the one set
  there. A user who is not on the page cannot sign in.
- **Microsoft sign-in only**: a member of the DR users group (the **DR Users Group** setting, an Entra group object ID) who is not
  on the Users page gets the DR User role. Being on the Users page always takes precedence.
- A deactivated user is refused, even if they are in the DR users group.

The Read-Only and Edit groups and the Administrators email list were removed from Settings. Their people were moved to the Users
page as Viewer, Full Access and Administrator when this change was deployed. Nothing outside the Users page decides a role now.

## Changing roles

Admins change roles on the Users page. A change applies on the person's next request, with no need to sign in again. The guards are
described in [Sign-in and users](sign-in-and-users.md): you cannot remove your own administrator access, and the last active
Administrator cannot be removed or demoted.

## Testing as another role

In the Development and Test environments an Admin can act as a lower role with the **Test role switcher** in the header. The API
honours it only for an Administrator, only outside Production, and records the real user in the audit log.

## Bootstrap administrator

`nathan.foster@bluegrassdevgroup.com` is an active Admin in every environment, restored on every API start (see
[Sign-in and users](sign-in-and-users.md#the-bootstrap-administrator)).
