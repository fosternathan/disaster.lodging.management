# Contracts

Hotel contracts and their amended versions (`/contracts`). Each contract is with **one hotel** for **one Disaster Response** and can
cover **many Lodging Requests**.

## Availability vs. signed status

Two separate ideas appear on every contract:

| | Meaning | Values |
|---|---|---|
| **Availability** | Is the contract live right now? Derived from its dates and its Disaster Response | `Active`, `Inactive` (dates not current), `Archived` (its Disaster Response is Closed) |
| **Signed Status** | The e-signature lifecycle | `Draft`, `Sent`, `Executed`, `Error`, `Voided` |

A contract can be *Executed* and still *Inactive* (it has not started) or *Archived* (its DR closed).

## The grid

Contracts are grouped by **Contract Id**: the contract is the parent row and its amendment history nests underneath it.
Columns include Contract Id, Contract Version, Change Description, Request Id, **VCN Number** (the VCNs of the staff requests on the
contract, comma-separated), Hotel, Disaster Response, Start / End Date, Nbr. Lodging Requests, Availability and Signed Status. It supports the same sorting, per-column filters, resizing, column
visibility and CSV export as every grid (see [Data grids](data-grids.md); it is hand-built with the same toolbar because of the nesting).

- **Filters:** Availability, Disaster Response and Signed Status, each with *Select all* / *Clear all*. Only **Active** contracts are
  shown by default; Inactive and Archived are one change of the Availability filter away. The Home tiles open this screen pre-filtered to Active or Inactive.
- **Expand all / Collapse all** controls the amendment history.
- The **Hotel** and **Disaster Response** cells link to those records (with a *Back to Contracts* breadcrumb).
- Row actions: **View** (read-only), **Edit**, **Delete**, **Amend**, **Generate** (send for signature) and expand/collapse history.

## The contract dialog

| Tab | Contents |
|---|---|
| Details | Disaster Response, Hotel, Start and End Date |
| Hotel | Single / Double / ADA / Conference room counts and their rates |
| Terms | Two columns. First: Reservation Type (Client / FTAP / Staff / OC, from the Reservation Type lookup), Cancellation Policy (24 / 48 / 72 / 73+ hours); second: Payment Method with the fields it asks for (**PO # / Details**; card last four and funded amount), **Confirmation Number** (the hotel's), Daily and One-Time Pet Fee, Daily Parking Fee, Daily Tax Rate, Notes |
| Lodging Requests | Which requests this contract covers. A **staff** contract (Reservation Type *Staff*) can only have staff requests (no client); client requests belong on client contracts. The picker hides client requests for a staff contract and the API rejects them. It shows each request's VCN Number beside its Request Id (a dash when it has none) and can be searched by it |
| Documents | Upload, download and delete files — PDF, DOC, DOCX, XLSX or PNG. Each has a category (Contract, Amendment, Folio, Invoice, Receipt, Reservation report, Other). Admins can switch a saved document between *Admin only* and visible to all; the change is saved with the contract |
| Links | Named external URLs, which Admins can switch the same way |

Which billing fields appear depends on the payment method's options on the [Lookups](settings.md#lookups) page: **Is a card** asks for Card Last Four and Card Funded Amount, **Requires a description** asks for **PO # / Details**. Both fields are optional, and saving clears whatever the chosen method does not ask for. Amendments carry both numbers forward.

Whether pets are allowed is copied from the hotel when the contract is created. Documents are stored on local disk in development and in Azure Blob Storage when configured.

## Taxes

On the contract's **Hotel** tab:

- **Default daily tax** is the contract-wide daily tax per room per night; it is 0 when none is entered.
- Each room row has its own **Daily Tax** between Rate and Total. Leave it empty to use the default daily tax; an entered amount, including 0, replaces it for that room type only. The row Total is rooms x (rate + daily tax).
- **Additional Taxes** adds as many extra taxes as needed (city, state, local, ...). Each picks a **Tax Type** from the Tax Type lookup (admins manage it on the Lookups page with **New Tax Type**) and a flat amount per room per night, which is added to **every** room type.

A room type's daily tax is therefore its own tax (or the contract rate) plus all additional taxes. The per-night cost is each room type's `count x (rate + daily tax)` summed (conference rooms included), and the contract total is that times the number of nights. The form, the contract document values (`SingleRoomTaxAmount`, `SingleRoomTaxStatus`, `TotalContractValue`, ...) and amendments all use the same rule; an amendment starts with the previous version's taxes.

## Signed dates and Duplicate

Two row actions for Full Access and Admin users:

- **Signed dates** records when the hotel and the Red Cross signed. Both dates are required and cannot be in the future; saving
  makes the contract's Signed Status *Executed*. **Mark not signed** clears them and returns an Executed contract to *Draft*.
  A Voided contract cannot be marked signed.
- **Duplicate** (latest version only) creates the next version with the same rooms, rates, taxes and terms from a new start date
  within the current dates. The current version ends on that date and its Lodging Requests move to the new one. Signed dates,
  documents and links stay on the old version.

The contract dialog also shows who created and last changed the contract.

## Reservation Report

**Reservation Report** (button at the left of the contract dialog's footer, for an existing contract) shows the report for *that* contract: its
hotel (a contract has one), room counts, rates, dates and cancellation policy, with totals, the DR, the contract id and version, and the
requests on it. The contract's **Confirmation Number**, when entered, prints under the hotel's address as `Conf #: …`; the PO number is
not on the report. A staff request shows as `<Request Id>:<VCN>` (for example `123-26-0002:123-0002`). The PDF header uses the site's
theme colour (blue in Test, teal in Production). The dialog offers:

| Action | Who | What it does |
|---|---|---|
| **Download** | Everyone | Saves `DR_<DR #>_<mmddyyyy_hhmmss>.pdf` |
| **Email** | Editors (Full Access, Admin) | Sends the PDF to the `DRResEmailTo` setting, from the `EmailFrom` mailbox, over SMTP (see below) |
| **Attach to Contract** | Editors | Saves the PDF as a contract document |

The PDF is built in the browser (`jspdf`, loaded only when needed). Email needs `DRResEmailTo` and `EmailFrom` filled in (Settings page)
plus a working transport; otherwise it reports "Unable to send email report." Download and Attach need neither.

### Email

Email is always sent by the API over SMTP, never by the browser. The SMTP host, port, username and password are not on the Settings
page: they are kept in the environment's Key Vault (`Email--SmtpHost`, `Email--SmtpPort`, `Email--SmtpUsername`, `Email--SmtpPassword`),
set with [`scripts/Set-AppSecrets.ps1`](../../scripts/Set-AppSecrets.ps1). Locally they are `Email:SmtpHost` and similar in user-secrets.
The API reads them at startup, so restart it after changing one. Host examples: `live.smtp.mailtrap.io` to deliver,
`sandbox.smtp.mailtrap.io` for a testing inbox. The port defaults to 587 (STARTTLS); 465 uses implicit TLS. With Mailtrap,
`EmailFrom` (on the Settings page) must be an address on a verified sending domain.

**Emailing the report completes the contract's fulfilled Lodging Requests** (only once the email has been sent):

- A request other than a New one is completed straight away.
- A New client request is completed when its assigned Single, Double and ADA rooms cover the rooms asked for.
- Staff rooms are never assigned, so New staff requests are covered by the contract's own Single, Double and ADA rooms. Requests already Completed keep their rooms, then the oldest is filled first.
- A New staff request's conference rooms must also be covered, by the contract's conference rooms. Cancelled requests are not changed.

## Contract document in the signing tool

Documents are created in **PandaDoc** or **DocuSign**, whichever the *Signing Provider* [setting](settings.md) names. Changing the setting
affects new documents only: each contract remembers the tool that made its document (`SigningProvider`), so its status is still read from,
and it is still removed from, that tool.

**Admins only**, and only for a **Draft** contract with no document yet. The **Generate contract** action creates the contract's
document from a template: the contract's values fill the template's tokens (`Contract.Id`, `Hotel.Name`,
`Rooms.Single.Count`, `Rooms.Single.Rate`, `Contract.StartDate`, ... — see `ContractSigningTokens`) and the hotel's contact email,
if it has one, is added as a recipient. The document id is saved as the contract's envelope ID and an **admin-only link**
named after the tool is added to the contract's Links, opening the document there. The document is created, not sent;
sending it is done in the signing tool, so the contract stays *Draft*.

### Templates

Admins set up any number of templates for each tool under *Signing Provider* on the [Settings](settings.md) page. Each has:

- **Template**: picked from a drop-down of the templates in the tool's account. The sign-in details must be saved first.
- **Used for**: New contract, Modification, Extension, Cancellation, or Any amendment without its own template.
- **Description**: optional; shown in the list and when generating.
- **Field mapping**: the template's own fields and variables, each with a drop-down of system fields grouped by Contract, Contract Hotel,
  Hotel, Lodging Request, Disaster Response and Amendment. Fields that match by name show what fills them and need no choice. Fields only the
  signer completes cannot be mapped.

A contract's document is **New** for version 0. For a later version it is an **Extension** or **Cancellation** when the newest lodging request on
it is one, and otherwise a **Modification** (for example a duplicated contract). The Generate window starts on the template for that use, or on the
one for any amendment when a later version has none of its own. An admin can choose another. When several fit, one must be chosen. The
contract's status is not part of the choice, because documents are only ever generated for a Draft (or Error) contract.

### Filling a template

Before creating, the app reads the template's real variables, fields and roles and fills each one it has a value for, matching names
loosely: case, spaces and punctuation are ignored, and the group can be left off when unambiguous (`Hotel Name`, `hotel_name` and
`Hotel.Name` all fill; `Start Date` fills `Contract.StartDate`; a bare `Name` is ambiguous and is not filled). Anything it could not fill,
and a missing signer (the hotel needs a contact email), is listed in a warning after generating. `GET /api/signing/templates/{id}/fields`
lists a template's fields and the app value that fills each one.

A field that does not match, or that should hold something else, is mapped in the template's **field mapping** (see below). A mapping wins
over an automatic match.

If the tool rejects the call (bad key, unknown template, a recipient role the template lacks, ...) the contract is set to *Error* with
the message shown on it; fix the cause and run **Generate contract** again.

Generating requires the contract to have a hotel and at least one lodging request assigned (otherwise the call returns 409).

The template-named values follow the contract templates' own spellings (`SingleRoomCount`, `SingleRoomRate`, `SingleRoomTaxAmount`,
`SingleRoomTaxStatus`, `TotalContractValue`, `NbrContractWeeks`, ...). Rules worth knowing:

- A room type the contract doesn't have (count 0) shows `0.00` for its rate and its daily tax, and `tax exempt` as its status.
- For a room type in use, `...TaxStatus` is `tax exempt` when it has no daily tax, otherwise `plus tax`.
- Per-night cost = every room type's `count x (rate + its daily tax)` (see Taxes above).
  `TotalContractValue` = per-night cost x nights; the contract form's grand total uses the same equation. `NbrContractWeeks` is the number of nights.
- Amendments: `AmendedContractNumber` is the amendment's own request id and `ContractNbr` is always the contract's version 0 (e.g. `42-0`). `AdditionalNotes` is the text typed in the Generate popup.
- The document is named `Contract for Emergency Disaster Lodging {Request Id}`, or `... Lodging Amendment {Request Id}` for an amendment.
- **PandaDoc: dropdowns and checkboxes need a merge field.** PandaDoc's API fills a field only by its *merge field* name (verified: sending the field id does nothing). In the template editor, set each field's merge field to the name the app uses (e.g. `SingleRoomTaxStatus`, `IsExtension`); a field without one is listed in the warning after generating and stays blank. Dropdown values must match an option label exactly (`tax exempt` / `plus tax`).

- **DocuSign: name fields with their Data Label.** DocuSign has no template variables, so every value goes into a field assigned to a recipient role, found by its Data Label (a radio group by its group name). Text, number, date, email, zip, checkbox, drop-down and radio fields can be filled; signatures, signing dates and names are the signer's. A drop-down or radio group is set only when the value is one of its options (either the text or the value); otherwise the warning says so. DocuSign's *pre-fill* fields, which belong to no recipient, are not listed or filled.

### Removing the document

Once a draft exists, the **Generate** icon becomes **Remove the signing document** (admins, Draft or Error contracts). After a confirmation it
archives the draft in the tool that made it (PandaDoc: `DELETE documents/{id}`, as it has no separate archive call; DocuSign: moved to the recycle bin; a document already gone counts as done),
removes the admin-only link, clears the envelope ID and error, and sets an Error contract back to Draft. If the tool refuses, the contract is
left unchanged and the error is shown. A DocuSign envelope that is no longer a draft is refused, because removing it would void it. Removing also clears the saved status.

### Signing status in the grid

The contracts grid has a **Signing Status** column (Draft, Sent, Viewed, Waiting approval, Approved, Completed, Declined, ...). When the grid
opens, and every 5 minutes while it stays open, it calls `POST /api/contracts/refresh-signing-status`, which reads each contract's document
from the tool that holds it and saves the status on the contract (`SigningStatus`, `SigningStatusCheckedAtUtc`). Rules:

- A contract with **no document** yet is skipped.
- A document that is **Completed** is skipped from then on, since it can't change again.
- A status is read again after one minute for PandaDoc and after 16 minutes for DocuSign, whose API rules allow one check per envelope every 15 minutes.
- A document the tool can't return (deleted there, or a placeholder id) is counted as failed and keeps its last status; the other contracts are still checked.
- Amendment rows show a dash; the status belongs to the contract version that holds the document.

The response is `{ checked, skipped, failed }`. The status is also on `GET /api/contracts` as `signingStatus`.

Each tool's sign-in details are entered under *Signing Provider* on the Settings page: the PandaDoc API key, or DocuSign's environment,
integration key, user ID, account ID and private key (see [DocuSign](../setup.md#docusign)). The API key and private key are stored encrypted and are never
shown again. A detail left blank there is read from configuration instead: Key Vault in Azure (`DocumentSigning--ApiKey`, `DocuSign--*`, set with
[`scripts/Set-AppSecrets.ps1`](../../scripts/Set-AppSecrets.ps1)), user-secrets locally. Changes take effect at once. Each tool also has a **Hotel Recipient Role**, the template role the
hotel contact is given. It must match the role name on every template and is `Hotel` when blank.

### API

All admin only.

- `GET /api/signing/providers`: the tools, which one is active, and what each still needs (credentials and templates).
- `GET /api/signing/templates`: the templates. `GET /api/signing/templates/{id}`: one template's roles, variables and fillable fields.
- `GET /api/signing/templates/{id}/fields`: every field with its type, role, options, whether the app can fill it, and the app value that does.
- `GET /api/signing/values`: the system fields a template field can be mapped to, with their labels and groups.
- `GET /api/contract-templates?provider=`, `POST`, `PUT /{id}`, `DELETE /{id}`: the templates set up in the app.
- `GET /api/contracts/{id}/signing-templates`: the templates a contract can use, and the one that fits it.
- `GET /api/signing/documents?search=` and `/api/signing/documents/{id}`: documents in the active tool.
- `POST /api/contracts/{id}/signing-document` `{ "contractTemplateId": 3, "notes": "..." }`: create the document. Both are optional. `templateId` names a template in the tool that is not set up in the app.

The template reads use the active tool, or another with `?provider=DocuSign`, so a tool can be set up before it is switched on.

### Adding another signing tool

The API only uses `IDocumentSigningProvider` (`LodgingOps.Application`). PandaDoc (`LodgingOps.Signing.PandaDoc`) and DocuSign
(`LodgingOps.Signing.DocuSign`) are separate libraries that reference nothing but the Application project. To add a tool, write a library that
implements the interface, name it in `SigningProviders`, give it settings in `AppSettingKeys` and `SettingsDocumentSigningSettings`, and
register it in `AddLodgingOpsDocumentSigning`. The endpoints, values and contract link do not change.

> The old placeholder `send-for-signature` endpoint (fake envelope ID) has been removed. Tracking a document's signed/declined state
> back from the signing tool (webhooks) is not built yet.

## Amendments

An amendment is a new version of a contract (same Contract Id, next version) with a **Change Description**, created when an
Extension or Cancellation changes an executed contract.

- **Amend** a contract: choose *Extension* or *Cancellation*, link an existing request or let the app **generate a Request ID**
  (requests are filtered by Disaster Response and operation), set the effective date and any room reductions.
  Extensions can extend the stay and reduce rooms; **adding rooms requires a new Contract**.
- **Date rules** (same as the original Power Apps app): an *Extension* starts at the current end date (locked) and must end after
  it; a *Cancellation* must start on or after the current start date and before the current end date, and cannot end after it.
- **What an amendment does:** the previous version's End Date is set to the new Start Date; the new version keeps the previous
  version's Signed Status; every Lodging Request on the previous version moves to the new version; and the amendment's own request is
  dated today, records the room change as its assigned rooms, and is marked *In Progress*.
- Each amendment has its own ID, `{ContractId}-A{n}`, its own date range, availability and signed status, and can be edited or deleted.
- Amendments are normally produced from the Lodging Request's [Cancel or Extend](lodging-requests.md#cancel-or-extend) action.

A Lodging Request newly attached to a contract becomes *In Progress* (a Completed or Cancelled one keeps its status).

Deleting a contract is refused while it still has Lodging Requests attached.
