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
| Signing Provider | The tool new contract documents are created in: PandaDoc (the default) or DocuSign. Editing it shows the chosen tool's sign-in details, recipient role and templates below the choice, and what the tool still needs. **Save** covers the choice and the details. The other tool's settings keep their values. Searching the table for one of them finds this row |
| PandaDoc API Key; DocuSign Environment, Integration Key, User ID, Account ID and Private Key | How the app signs in to each tool. The API key and private key are stored encrypted, never shown again and hidden in the logs: leave one blank to keep it, type a new one to replace it, or choose **Remove**. A blank detail is read from Key Vault (or user-secrets locally) |
| PandaDoc / DocuSign Hotel Recipient Role | The template role the hotel contact is given; *Hotel* when blank |

**Contract templates** are listed below those settings, separately for each tool, and are saved as they are added, edited or deleted. They can be set up
before the tool is switched on, once its sign-in details are saved. See [Templates](contracts.md#templates).

The SMTP and mailbox sign-in credentials are not here; they are environment configuration in Key Vault.

The two welcome messages are edited with the rich text editor, can be up to 200,000 characters each (pasted images count),
and start with sample text when first created. For columns, insert a table with one row: it is shown without borders. Clearing all the text hides the message, and it stays cleared.

The page changes stored settings only when an admin saves a row.

## Lookups

Each Payment Method has two options that decide what a contract paid that way asks for: **Is a card** (last four digits and funded amount) and **Requires a description** (PO # or other details). Direct Bill starts with a description and Credit Card as a card; a method can have both or neither.

Admins manage the drop-down lists (Reservation Type, Request Type, Payment Method and the rest) on the **Lookups** page. A value
can be renamed, reordered or hidden; "deleting" one only hides it from new selections. Values the application logic depends on
cannot be hidden, only renamed: *Other* (pet type), both payment methods, the 24 and 48 hour cancellation policies, the
Client and Staff reservation types, and every built-in Request Type and Lodging Request Status.
