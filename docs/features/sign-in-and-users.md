# Sign-in and users

Everyone signs in on the **Lodging Operations sign-in page**, which offers two ways in. Who may sign in, and with which role,
is managed by administrators on the **Users** page. For the roles themselves see [Roles and permissions](roles-and-permissions.md).

## The sign-in page

- **Sign in with Microsoft** uses Entra ID (the organization tenant). It is **disabled** when the app was built without the Entra
  app registration details (`VITE_ENTRA_CLIENT_ID` / `VITE_ENTRA_TENANT_ID`), and the page says it is not set up for this
  environment. In that case email sign-in is the only way in.
- **Sign in with email** takes an email address. The app emails a six-digit code to it; the person types the code to finish
  signing in. The code expires after **10 minutes**, can be used **once**, and is refused after **5** wrong tries.
- The page gives the same answer for every address (a code is only emailed to someone who has been given access), so it cannot be
  used to find out who has access.

Limits on codes, so that nobody can flood a mailbox or guess a code:

| Rule | Value |
|---|---|
| Wait between codes for one address | 60 seconds |
| Codes per address per hour | 5 |
| Wrong attempts per code | 5 |
| Code lifetime | 10 minutes, single use |

Each request is also covered by the API's rate limit for sign-in and emailed requests (`heavy` policy).

## Sessions

A successful email sign-in starts a **session**, and the browser sends its token with every request. **Remember me on this
computer**, next to the code, decides how long it lasts:

| Remember me | Closing the browser | Session length |
|---|---|---|
| Not ticked | Signs the person out (the token is kept for that tab only) | **8 hours** (`Auth:SessionHours` to change it) |
| Ticked | Keeps them signed in | **30 days** from signing in (`Auth:RememberedSessionDays` to change it, 1 to 365) |

Leave it unticked on a shared computer: anyone using the same browser profile stays signed in as that person. Either kind of
session ends early when the user signs out. The API stores only a hash of each token. Role and active status are read on every request, so a change on the Users
page applies at the person's next request, and a deactivated person's existing session stops working at once.

When a session is rejected, the app returns to the sign-in page with *Your session has ended. Sign in again.*

## The Users page (`/users`, Admin only)

Lists everyone who may sign in: name, email, role, status (Active or Inactive) and last sign-in. The grid has the standard
sorting, filtering, column and CSV export features.

- **Add User** takes an email address, a name, a role and whether they are active. **Send an invitation email** is ticked by
  default. The invitation says which role they have and how to sign in (open the sign-in page, choose email). It contains no
  code. If the email cannot be sent, the user is still added and the page says the invitation did not go out.
- **Edit** changes the name, role and active flag. The email address cannot be changed; remove the user and add them again.
- **Remove** deletes the user. They can no longer sign in. Their sessions end with them.

Guards that stop an administrator locking everyone out:

- You cannot remove your own administrator access, or remove yourself.
- The last active Administrator cannot be deactivated, demoted or removed.
- Deactivated users keep their record (so their history stays readable) but cannot sign in, even if they are in the DR users
  group.

Every change to a user is recorded in the Audit Logs screen.

## Sign-in method per user

Each user has a **Sign-in method**, chosen on the Users page: **Email code**, **Microsoft (Entra ID)**, or **Email code or Microsoft**.

- A new user defaults to **Email code**. Existing users were set to **Email code or Microsoft** when this was added, so nobody lost access.
- A method that is not allowed is refused: no code is emailed to a Microsoft-only user, and a valid Microsoft token gives no access to an email-only user. Both are written to the security log. Changing a user's method takes effect on their next request, and ends their email sessions if they are moved to Microsoft only.
- **Microsoft is only available where Entra ID is set up** (`AzureAd:ClientId` on the API, the Entra settings in the web build). Elsewhere the Microsoft options are disabled in the Users page and the API refuses them for new assignments, so every user signs in by email code. A user who already has a Microsoft option can still be edited.
- The bootstrap administrator is created with **Email code or Microsoft**, so access can always be recovered.
- The invitation email describes the way in that matches the user's method. Both it and the sign-in code email end with **Sign in at: <web app address>**. The address is the browser's own origin when that is one of the allowed CORS origins (so a forged header cannot put another site in an email), otherwise `Web:BaseUrl`, otherwise the first allowed origin (`frontendOrigin` in the deployment). No link is added if none is configured.

## The bootstrap administrator

`nathan.foster@bluegrassdevgroup.com` is an active Administrator in **every environment**. The API makes sure of this on every start: if
the user is missing, deactivated or demoted, it is restored. The address can be changed for another tenant with
`Auth:BootstrapAdminEmail` (set from the `BOOTSTRAP_ADMIN_EMAIL` GitHub environment variable; blank keeps the built-in address).

## Sample users (Test and local development)

The test data set ([Running and testing](../running.md)) adds one sample person per role below Admin, so each role can be tried:

| Email | Role |
|---|---|
| `fullaccess@example.org` | Full Access |
| `viewer@example.org` | Viewer |
| `dr.user@example.org` | DR User (assigned to Hurricane Test) |

Resetting to test data does not remove any users, and never changes the role of an existing user.

## Configuration

| Setting | Where | What |
|---|---|---|
| Microsoft sign-in | GitHub environment variable `ENTRA_SIGNIN_ENABLED` (`true` turns it on) and the Entra app registrations | See [Deployment](../deployment.md#entra-app-registrations-terraform) |
| Sign-in email (SMTP) | Key Vault (`Email:SmtpHost`, `Email:SmtpPort`, `Email:SmtpUsername`, `Email:SmtpPassword`), or user secrets locally | The same SMTP settings used for all outbound email; see [Setup](../setup.md) |
| Sender address | Settings page, **Email From** | The `From:` of sign-in codes and invitations |
| Session length | `Auth:SessionHours` (default 8) | How long an email sign-in lasts |
| Remembered session length | `Auth:RememberedSessionDays` (default 30, 1 to 365) | How long an email sign-in lasts with **Remember me** ticked |

**Local development without an email server.** If no SMTP host is configured in the Development environment, the sign-in code is
written to the API console (as a warning, labelled *Development sign-in code*) so you can finish signing in. Nothing is emailed.

## Test-environment sign-in helper

`POST /api/test-data/sign-in` with `{ "email": "..." }` starts a session for an active user **without** the emailed code. It
exists so the automated end-to-end run can sign in as each sample user without a mailbox. It answers 404 outside the Development
and Test environments. In Development it needs nothing more. In Test it is **off unless `TestSignIn:Key` is configured** (16+
characters), and every call must then send that value in the `X-Test-Key` header, otherwise it answers 404. The deployed Test
environment sets no key, so the helper is disabled there. The CI end-to-end job and `docker-compose.test.yml` set a key of their
own (the e2e run reads it from `E2E_TEST_SIGNIN_KEY`). Never set a key on a host that is reachable from the internet.

## Testing as another role

An Administrator in the Development and Test environments can use the **Test role switcher** in the header to act as a lower role.
The API honours it only for an Administrator, and only outside Production.
