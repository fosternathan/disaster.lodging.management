namespace LodgingOps.Domain.Entities;

/// <summary>The e-signature tools the app can use. The name is the value of the Signing Provider setting and is saved on each contract that has a document.</summary>
public static class SigningProviders
{
    public const string PandaDoc = "PandaDoc";
    public const string DocuSign = "DocuSign";

    /// <summary>Used while the setting is blank, and for documents made before the provider was recorded.</summary>
    public const string Default = PandaDoc;

    public static readonly IReadOnlyList<string> All = [PandaDoc, DocuSign];

    /// <summary>The provider's exact name whatever the casing; the default for a blank; null when it is not a known provider.</summary>
    public static string? Find(string? name) =>
        string.IsNullOrWhiteSpace(name) ? Default : All.FirstOrDefault(p => string.Equals(p, name.Trim(), StringComparison.OrdinalIgnoreCase));
}
