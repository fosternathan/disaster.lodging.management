# Settings

Admin-only information page (`/settings`). Non-admins see an *Admin access required* message.

Settings is a table of the application's stored settings, each with an edit button. Settings that decided who may sign in are
no longer here: people and their roles are on the [Users](sign-in-and-users.md) page. The Administrators list, the Edit Group and
the Read-Only Group were removed from this table.

| Setting | What it is |
|---|---|
| Welcome Message | Formatted message at the top of the [Home](home.md) page |
| DR User Welcome Message | Formatted message at the top of the [DR User's page](dr-requests.md) |
| DR Reservation Email To | Address that receives Disaster Response lodging emails |
| DR Users Group | Entra ID group (object ID) whose members get the DR User role, for Microsoft sign-in |
| Requestor Groups | Optional Entra ID group object IDs (separated by `;`) that narrow the Requestor drop-down on a lodging request; blank lists everyone in the tenant |
| Email From | The sender address for outbound email, including sign-in codes and invitations |
| Mailbox Import Enabled / Poll Minutes | Whether, and how often, the staff request mailbox is checked |
| Signing Provider | The tool new contract documents are created in: PandaDoc (the default) or DocuSign. Takes effect at once. Editing it shows the chosen tool's settings (the next three rows) below the choice, and one **Save** covers both. The other tool's settings keep their values. Searching the table for one of them finds this row |
| PandaDoc / DocuSign Contract Template and Amendment Template | Each tool's template IDs for the initial contract and for an amendment |
| PandaDoc / DocuSign Hotel Recipient Role | The template role the hotel contact is given; *Hotel* when blank |
| PandaDoc / DocuSign Field Mapping | Template names to fill with an app value, one `Template Field = App.Value` per line. Only needed for names the app does not match by itself; checked when saved. See [Filling a template](contracts.md#filling-a-template) |

Credentials (SMTP, mailbox sign-in, PandaDoc API key, DocuSign credentials) are not here; they are environment configuration in Key Vault.

The two welcome messages are edited with the rich text editor, can be up to 200,000 characters each (pasted images count),
and start with sample text when first created. For columns, insert a table with one row: it is shown without borders. Clearing all the text hides the message, and it stays cleared.

The page changes stored settings only when an admin saves a row.

## Lookups

Each Payment Method has two options that decide what a contract paid that way asks for: **Is a card** (last four digits and funded amount) and **Requires a description** (PO # or other details). Direct Bill starts with a description and Credit Card as a card; a method can have both or neither.

Admins manage the drop-down lists (Reservation Type, Request Type, Payment Method and the rest) on the **Lookups** page. A value
can be renamed, reordered or hidden; "deleting" one only hides it from new selections. Values the application logic depends on
cannot be hidden, only renamed: *Other* (pet type), both payment methods, the 24 and 48 hour cancellation policies, the
Client and Staff reservation types, and every built-in Request Type and Lodging Request Status.
