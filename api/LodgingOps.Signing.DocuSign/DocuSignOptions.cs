using System.Security.Cryptography;

namespace LodgingOps.Signing.DocuSign;

/// <summary>The credentials of a DocuSign app that signs in with JWT Grant. They come from the Settings page (secrets encrypted) or configuration (Key Vault in Azure).</summary>
/// <param name="Environment">"Production", or anything else (including blank) for the developer demo environment.</param>
/// <param name="IntegrationKey">The app's integration key (client id).</param>
/// <param name="UserId">The user id (GUID) of the DocuSign user the app acts as.</param>
/// <param name="AccountId">The API account id; blank uses the user's default account.</param>
/// <param name="PrivateKey">The app's RSA private key (PEM). Line breaks may be written as \n.</param>
public sealed record DocuSignOptions(string Environment, string IntegrationKey, string UserId, string AccountId, string PrivateKey)
{
    /// <summary>A record prints every member; this one holds a private key, so it prints none.</summary>
    public override string ToString() => nameof(DocuSignOptions);

    /// <summary>Whether the text is an RSA private key that can be signed with. Nothing about the key is ever reported.</summary>
    public static bool IsPrivateKey(string pem)
    {
        try
        {
            using var rsa = LoadPrivateKey(pem);
            rsa.SignData([1], HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            return true;
        }
        catch (Exception ex) when (ex is ArgumentException or CryptographicException) { return false; }
    }

    internal static RSA LoadPrivateKey(string pem)
    {
        var rsa = RSA.Create();
        try { rsa.ImportFromPem(pem.Replace("\\n", "\n")); return rsa; }
        catch { rsa.Dispose(); throw; }
    }

    public bool IsProduction => string.Equals(Environment.Trim(), "Production", StringComparison.OrdinalIgnoreCase);

    /// <summary>The sign-in host, which is also the token's audience.</summary>
    public string AuthHost => IsProduction ? "account.docusign.com" : "account-d.docusign.com";

    /// <summary>The DocuSign web app.</summary>
    public string WebHost => IsProduction ? "apps.docusign.com" : "apps-d.docusign.com";

    /// <summary>The credentials that are not set, named as the admin knows them.</summary>
    public IReadOnlyList<string> Missing()
    {
        var missing = new List<string>();
        if (string.IsNullOrWhiteSpace(IntegrationKey)) missing.Add("DocuSign integration key");
        if (string.IsNullOrWhiteSpace(UserId)) missing.Add("DocuSign user ID");
        if (string.IsNullOrWhiteSpace(PrivateKey)) missing.Add("DocuSign private key");
        return missing;
    }
}
