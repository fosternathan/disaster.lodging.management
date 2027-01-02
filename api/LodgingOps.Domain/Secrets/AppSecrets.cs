namespace LodgingOps.Domain.Secrets;

/// <summary>
/// Environment configuration the API reads from configuration rather than from the database: credentials and the email,
/// mailbox-import settings, and the PandaDoc and DocuSign credentials. In Azure they live in the environment's Key Vault (set with
/// scripts/Set-AppSecrets.ps1) and are loaded at startup; locally they come from user secrets or environment variables under
/// the same configuration keys.
/// </summary>
public static class AppSecrets
{
    /// <summary>The value the secrets script creates before a real one is set. Treated as "not configured", also when typed as changeMe or ChangeMe.</summary>
    public const string Placeholder = "CHANGE-ME";

    // Configuration keys.
    public const string EmailSmtpHost = "Email:SmtpHost";
    public const string EmailSmtpPort = "Email:SmtpPort";
    public const string EmailSmtpUsername = "Email:SmtpUsername";
    public const string EmailSmtpPassword = "Email:SmtpPassword";
    public const string MailboxImportAddress = "MailboxImport:Address";
    public const string MailboxImportHost = "MailboxImport:Host";
    public const string MailboxImportPort = "MailboxImport:Port";
    public const string MailboxImportAuthMethod = "MailboxImport:AuthMethod";
    public const string MailboxImportUsername = "MailboxImport:Username";
    public const string MailboxImportPassword = "MailboxImport:Password";
    /// <summary>The PandaDoc API key (the name predates DocuSign).</summary>
    public const string DocumentSigningApiKey = "DocumentSigning:ApiKey";
    public const string DocuSignEnvironment = "DocuSign:Environment";
    public const string DocuSignIntegrationKey = "DocuSign:IntegrationKey";
    public const string DocuSignUserId = "DocuSign:UserId";
    public const string DocuSignAccountId = "DocuSign:AccountId";
    public const string DocuSignPrivateKey = "DocuSign:PrivateKey";
    /// <summary>The key another application (DIMS) sends to read hotels by DR. DIMS holds the same value under the same name.</summary>
    public const string LodgingApiKey = "LodgingApi:Key";

    /// <summary>
    /// Key Vault secret name for each configuration key the API loads. Key Vault names allow only letters, digits and hyphens,
    /// so ":" becomes "--" (the convention the .NET Key Vault configuration provider uses).
    /// </summary>
    public static readonly IReadOnlyList<(string SecretName, string ConfigKey)> KeyVaultMap =
    [
        ("Email--SmtpHost", EmailSmtpHost),
        ("Email--SmtpPort", EmailSmtpPort),
        ("Email--SmtpUsername", EmailSmtpUsername),
        ("Email--SmtpPassword", EmailSmtpPassword),
        ("MailboxImport--Address", MailboxImportAddress),
        ("MailboxImport--Host", MailboxImportHost),
        ("MailboxImport--Port", MailboxImportPort),
        ("MailboxImport--AuthMethod", MailboxImportAuthMethod),
        ("MailboxImport--Username", MailboxImportUsername),
        ("MailboxImport--Password", MailboxImportPassword),
        ("DocumentSigning--ApiKey", DocumentSigningApiKey),
        ("DocuSign--Environment", DocuSignEnvironment),
        ("DocuSign--IntegrationKey", DocuSignIntegrationKey),
        ("DocuSign--UserId", DocuSignUserId),
        ("DocuSign--AccountId", DocuSignAccountId),
        ("DocuSign--PrivateKey", DocuSignPrivateKey),
        ("LodgingApi--Key", LodgingApiKey),
    ];

    /// <summary>The value if it is a real one; empty for a missing, blank or still-placeholder value.</summary>
    public static string Usable(string? value) =>
        string.IsNullOrWhiteSpace(value) || IsPlaceholder(value) ? string.Empty : value.Trim();

    private static bool IsPlaceholder(string value) =>
        string.Equals(value.Trim().Replace("-", ""), Placeholder.Replace("-", ""), StringComparison.OrdinalIgnoreCase);
}
