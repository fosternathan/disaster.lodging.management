namespace LodgingOps.Domain.Entities;

/// <summary>
/// The settings the app keeps in the database and shows on the Settings page. Add an entry here to introduce a new setting.
/// Credentials (including the PandaDoc and DocuSign ones) and the email and mailbox-import settings are not here: they are environment configuration in Key
/// Vault (see LodgingOps.Domain.Secrets.AppSecrets). Who may sign in, and with which role, is managed on the Users page
/// (AppUser), not here.
/// </summary>
public static class AppSettingKeys
{
    public const string DrResEmailTo = "DRResEmailTo";
    public const string DrUsersGroup = "DrUsersGroup";
    public const string EmailFrom = "EmailFrom";
    public const string RequestorGroups = "RequestorGroups";

    // Rich-text (HTML) welcome messages: WelcomeMessage on the Home page, DrWelcomeMessage on the DR User's page.
    public const string WelcomeMessage = "WelcomeMessage";
    public const string DrWelcomeMessage = "DrWelcomeMessage";
    public const int WelcomeMessageMaxLength = 200_000;

    // Inbound mailbox import: whether the app polls the mailbox, and how often. The address, host, port and sign-in are
    // configuration (Key Vault), see AppSecrets.
    public const string MailboxImportEnabled = "MailboxImportEnabled";
    public const string MailboxImportPollMinutes = "MailboxImportPollMinutes";

    // Document signing: which tool is used, and for each tool the templates a contract and an amendment are created from, the
    // template role for the hotel, and the template names that need to be mapped to an app value. The credentials are
    // configuration (Key Vault), see AppSecrets. The DocumentSigning* template keys are PandaDoc's; they predate DocuSign.
    public const string DocumentSigningProvider = "DocumentSigningProvider";
    public const string DocumentSigningContractTemplateId = "DocumentSigningContractTemplateId";
    public const string DocumentSigningAmendmentTemplateId = "DocumentSigningAmendmentTemplateId";
    public const string DocumentSigningRecipientRole = "DocumentSigningRecipientRole";
    public const string PandaDocFieldMapping = "PandaDocFieldMapping";
    public const string DocuSignContractTemplateId = "DocuSignContractTemplateId";
    public const string DocuSignAmendmentTemplateId = "DocuSignAmendmentTemplateId";
    public const string DocuSignRecipientRole = "DocuSignRecipientRole";
    public const string DocuSignFieldMapping = "DocuSignFieldMapping";

    private const string MappingHelp = " One per line, as Template Field = App.Value (for example: Lodging Property = Hotel.Name). Only needed for names the app does not match by itself. The app values are listed at /api/signing/values.";

    /// <summary>The value of MailboxImport:AuthMethod that signs in as the API's Azure identity (no password).</summary>
    public const string AuthMethodOAuth = "OAuth";

    public static readonly IReadOnlyList<(string Key, string DisplayName, string Description)> Known =
    [
        (WelcomeMessage, "Welcome Message", "Shown at the top of the Home page. Clear all text to hide it."),
        (DrWelcomeMessage, "DR User Welcome Message", "Shown at the top of the Lodging Requests page to DR users. Clear all text to hide it."),
        (DrResEmailTo, "DR Reservation Email To", "Address that receives Disaster Response lodging emails."),
        (DrUsersGroup, "DR Users Group", "Entra ID group (object ID) whose members can submit lodging requests for the Disaster Responses they are assigned to."),
        (RequestorGroups, "Requestor Groups", "Optional semicolon-separated Entra ID group object IDs. When set, the Requestor drop-down on a lodging request lists only members of these groups; when blank it lists every user in the tenant."),
        (EmailFrom, "Email From", "Mailbox that outbound application email is sent from."),
        (MailboxImportEnabled, "Mailbox Import Enabled", "True to poll the mailbox for staff lodging request emails."),
        (MailboxImportPollMinutes, "Mailbox Import Poll Minutes", "How often, in minutes, the mailbox is checked. Defaults to 5."),
        (DocumentSigningProvider, "Signing Provider", "The tool new contract documents are created in: PandaDoc or DocuSign. Documents already created stay with the tool that made them."),
        (DocumentSigningContractTemplateId, "PandaDoc Contract Template", "Template (ID) the initial contract (version 0) document is created from."),
        (DocumentSigningAmendmentTemplateId, "PandaDoc Amendment Template", "Template (ID) a contract amendment (version 1 or later) document is created from."),
        (DocumentSigningRecipientRole, "PandaDoc Hotel Recipient Role", "Template role given to the hotel contact when a document is created. Defaults to Hotel."),
        (PandaDocFieldMapping, "PandaDoc Field Mapping", "PandaDoc variables and merge fields to fill with an app value." + MappingHelp),
        (DocuSignContractTemplateId, "DocuSign Contract Template", "Template (ID) the initial contract (version 0) envelope is created from."),
        (DocuSignAmendmentTemplateId, "DocuSign Amendment Template", "Template (ID) a contract amendment (version 1 or later) envelope is created from."),
        (DocuSignRecipientRole, "DocuSign Hotel Recipient Role", "Template role given to the hotel contact when an envelope is created. Defaults to Hotel."),
        (DocuSignFieldMapping, "DocuSign Field Mapping", "DocuSign fields (by Data Label) to fill with an app value." + MappingHelp),
    ];

    /// <summary>
    /// The value a setting starts with when its row is first created; blank when not listed. A saved value, including a
    /// cleared one, is never replaced.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> InitialValues = new Dictionary<string, string>
    {
        [DocumentSigningProvider] = SigningProviders.Default,
        [WelcomeMessage] =
            "<h2>Welcome to the Disaster Lodging Management Tool</h2>" +
            "<p>Your one place to request, track and manage lodging for disaster response clients. Thank you for the work you do to support the people we serve.</p>" +
            "<hr>" +
            // A table with a single row is shown as borderless columns (see WelcomeMessage.tsx).
            "<table><tbody><tr><td>" +
            "<h3>&#128203; Rules &amp; Reminders</h3><ul>" +
            "<li><b>Submit requests early.</b> Enter lodging requests as soon as the need is known so hotels can be secured.</li>" +
            "<li><b>Keep client information accurate.</b> Verify names, dates and room counts before submitting.</li>" +
            "<li><b>Amend, don't duplicate.</b> If something changes, amend the existing request instead of creating a new one.</li>" +
            "<li><b>Protect privacy.</b> Client details are for authorized staff only. Never share them outside the tool.</li>" +
            "<li><b>Contracts require approval.</b> Do not commit to a hotel until the contract is approved.</li></ul>" +
            "<h3>&#128172; Need Additional Help?</h3>" +
            "<p>Questions, problems or ideas for improving the tool? Contact <a href=\"https://www.google.com\">Lodging Support</a> and include a short description and the request number if you have one.</p>" +
            "</td><td>" +
            "<h3>&#128279; Helpful Links</h3><ul>" +
            "<li><a href=\"https://www.google.com\">Emergency Preparedness</a></li>" +
            "<li><a href=\"https://www.google.com\">Document Library</a></li>" +
            "<li><a href=\"https://www.google.com\">Disaster Relief &amp; Recovery</a></li>" +
            "<li><a href=\"https://www.google.com\">Lodging Team Resources</a></li></ul>" +
            "</td></tr></tbody></table>",
        [DrWelcomeMessage] =
            "<h2>Welcome, DR team (TEST MESSAGE)</h2>" +
            "<p>This is a test message shown only to DR users on the Lodging Requests screen. See <a href=\"https://www.google.com\">Disaster Lodging Guidance</a>.</p>",
    };

    /// <summary>
    /// Settings whose values must never be returned to the browser or written to the audit log. Empty now that credentials
    /// live in Key Vault; kept so a future secret stored in the database is masked by default.
    /// </summary>
    public static readonly IReadOnlySet<string> Secrets =
        new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    public static bool IsSecret(string key) => Secrets.Contains(key);

    /// <summary>The friendly name shown on the Settings page; falls back to the key for an unknown setting.</summary>
    public static string DisplayNameFor(string key) =>
        Known.FirstOrDefault(k => string.Equals(k.Key, key, StringComparison.OrdinalIgnoreCase)).DisplayName ?? key;
}
