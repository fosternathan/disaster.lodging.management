namespace LodgingOps.Domain.Entities;

/// <summary>
/// The settings the app keeps in the database and shows on the Settings page. Add an entry here to introduce a new setting.
/// Credentials and the email, mailbox-import and PandaDoc settings are not here: they are environment configuration in Key
/// Vault (see LodgingOps.Domain.Secrets.AppSecrets). Who may sign in, and with which role, is managed on the Users page
/// (AppUser), not here.
/// </summary>
public static class AppSettingKeys
{
    public const string DrResEmailTo = "DRResEmailTo";
    public const string DrUsersGroup = "DrUsersGroup";
    public const string EmailFrom = "EmailFrom";
    public const string RequestorGroups = "RequestorGroups";

    // Inbound mailbox import: whether the app polls the mailbox, and how often. The address, host, port and sign-in are
    // configuration (Key Vault), see AppSecrets.
    public const string MailboxImportEnabled = "MailboxImportEnabled";
    public const string MailboxImportPollMinutes = "MailboxImportPollMinutes";

    // Document signing: the templates a contract and an amendment are created from, and the template role for the hotel.
    // The API key is configuration (Key Vault), see AppSecrets.
    public const string DocumentSigningContractTemplateId = "DocumentSigningContractTemplateId";
    public const string DocumentSigningAmendmentTemplateId = "DocumentSigningAmendmentTemplateId";
    public const string DocumentSigningRecipientRole = "DocumentSigningRecipientRole";

    /// <summary>The value of MailboxImport:AuthMethod that signs in as the API's Azure identity (no password).</summary>
    public const string AuthMethodOAuth = "OAuth";

    public static readonly IReadOnlyList<(string Key, string DisplayName, string Description)> Known =
    [
        (DrResEmailTo, "DR Reservation Email To", "Address that receives Disaster Response lodging emails."),
        (DrUsersGroup, "DR Users Group", "Entra ID group (object ID) whose members can submit lodging requests for the Disaster Responses they are assigned to."),
        (RequestorGroups, "Requestor Groups", "Optional semicolon-separated Entra ID group object IDs. When set, the Requestor drop-down on a lodging request lists only members of these groups; when blank it lists every user in the tenant."),
        (EmailFrom, "Email From", "Mailbox that outbound application email is sent from."),
        (MailboxImportEnabled, "Mailbox Import Enabled", "True to poll the mailbox for staff lodging request emails."),
        (MailboxImportPollMinutes, "Mailbox Import Poll Minutes", "How often, in minutes, the mailbox is checked. Defaults to 5."),
        (DocumentSigningContractTemplateId, "PandaDoc Contract Template", "Template (ID) the initial contract (version 0) document is created from."),
        (DocumentSigningAmendmentTemplateId, "PandaDoc Amendment Template", "Template (ID) a contract amendment (version 1 or later) document is created from."),
        (DocumentSigningRecipientRole, "PandaDoc Hotel Recipient Role", "Template role given to the hotel contact when a document is created. Defaults to Hotel."),
    ];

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
