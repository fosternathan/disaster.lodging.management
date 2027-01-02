namespace LodgingOps.Signing.DocuSign;

/// <summary>The credentials of a DocuSign app that signs in with JWT Grant. They come from configuration (Key Vault in Azure), never from the database.</summary>
/// <param name="Environment">"Production", or anything else (including blank) for the developer demo environment.</param>
/// <param name="IntegrationKey">The app's integration key (client id).</param>
/// <param name="UserId">The user id (GUID) of the DocuSign user the app acts as.</param>
/// <param name="AccountId">The API account id; blank uses the user's default account.</param>
/// <param name="PrivateKey">The app's RSA private key (PEM). Line breaks may be written as \n.</param>
public sealed record DocuSignOptions(string Environment, string IntegrationKey, string UserId, string AccountId, string PrivateKey)
{
    /// <summary>A record prints every member; this one holds a private key, so it prints none.</summary>
    public override string ToString() => nameof(DocuSignOptions);

    public bool IsProduction => string.Equals(Environment.Trim(), "Production", StringComparison.OrdinalIgnoreCase);

    /// <summary>The sign-in host, which is also the token's audience.</summary>
    public string AuthHost => IsProduction ? "account.docusign.com" : "account-d.docusign.com";

    /// <summary>The DocuSign web app.</summary>
    public string WebHost => IsProduction ? "apps.docusign.com" : "apps-d.docusign.com";

    /// <summary>The credentials that are not set, named as the admin knows them.</summary>
    public IReadOnlyList<string> Missing()
    {
        var missing = new List<string>();
        if (string.IsNullOrWhiteSpace(IntegrationKey)) missing.Add("DocuSign integration key (DocuSign--IntegrationKey)");
        if (string.IsNullOrWhiteSpace(UserId)) missing.Add("DocuSign user ID (DocuSign--UserId)");
        if (string.IsNullOrWhiteSpace(PrivateKey)) missing.Add("DocuSign private key (DocuSign--PrivateKey)");
        return missing;
    }
}
