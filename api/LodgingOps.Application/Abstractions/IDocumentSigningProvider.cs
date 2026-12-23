namespace LodgingOps.Application.Abstractions;

/// <summary>A reusable document template held by the signing provider.</summary>
public record SigningTemplate(string Id, string Name);

/// <summary>A document held by the signing provider. <see cref="WebUrl"/> opens it in the provider's own web app.</summary>
public record SigningDocument(string Id, string Name, string Status, string WebUrl);


/// <summary>What a template expects: the recipient roles, merge tokens and form fields it defines (names must match exactly to be filled).</summary>
/// <param name="DefaultedTokens">Tokens that already carry a default value in the template, so leaving them unfilled is fine.</param>
/// <param name="BooleanFields">Fields that are checkboxes and take true/false rather than text.</param>
/// <param name="UnlinkedFields">Dropdown/checkbox fields (by their field id) that have no merge field name, so the API cannot fill them.</param>
public record SigningTemplateDetails(string Id, string Name, IReadOnlyList<string> Roles, IReadOnlyList<string> Tokens, IReadOnlyList<string> Fields,
    IReadOnlyList<string>? DefaultedTokens = null, IReadOnlyList<string>? BooleanFields = null, IReadOnlyList<string>? UnlinkedFields = null);

/// <summary>A person who fills in or signs the document. <see cref="Role"/> must match a role defined on the template.</summary>
public record SigningRecipient(string Email, string? FirstName, string? LastName, string Role);

/// <param name="TemplateId">The provider's template to create the document from.</param>
/// <param name="Name">The new document's name.</param>
/// <param name="Fields">Template form fields and the values to pre-fill them with (field name to value).</param>
/// <param name="BooleanFields">Names of <paramref name="Fields"/> that are checkboxes; their value is sent as true/false (Yes/true/X = true).</param>
/// <param name="Tokens">Template placeholders and the values to fill them with (token name to value).</param>
public record CreateSigningDocumentRequest(
    string TemplateId,
    string Name,
    IReadOnlyList<SigningRecipient> Recipients,
    IReadOnlyDictionary<string, string> Tokens,
    IReadOnlyDictionary<string, string>? Fields = null,
    IReadOnlySet<string>? BooleanFields = null);

/// <summary>
/// The provider-neutral contract for an e-signature / document tool. The app only ever talks to this interface, so PandaDoc
/// (see the LodgingOps.Signing.PandaDoc library) can be replaced by another tool by writing one new implementation and
/// changing the <c>DocumentSigning:Provider</c> configuration value; nothing else in the API changes.
/// </summary>
public interface IDocumentSigningProvider
{
    /// <summary>Display name of the tool (e.g. "PandaDoc"), used for the contract link's label.</summary>
    string Name { get; }

    Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct);

    /// <summary>The roles, tokens and fields a template defines, so values and signers can be matched to it.</summary>
    Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct);

    /// <param name="search">Optional text to match against document names.</param>
    Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct);

    Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct);

    /// <summary>Removes a draft document from the signing tool so it no longer shows there. An already-missing document is not an error.</summary>
    Task ArchiveDocumentAsync(string documentId, CancellationToken ct);

    /// <summary>Creates a new document from a template, filling the tokens and recipients.</summary>
    Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct);
}

/// <summary>Provider-neutral signing configuration, read at call time so an admin can change it without a restart.</summary>
public record DocumentSigningSettings(string ApiKey, string ContractTemplateId, string AmendmentTemplateId, string RecipientRole)
{
    /// <summary>The initial contract (version 0) and each amendment (version 1 or later) have their own template.</summary>
    public string TemplateIdFor(int contractVersion) => contractVersion > 0 ? AmendmentTemplateId : ContractTemplateId;
}

public interface IDocumentSigningSettings
{
    Task<DocumentSigningSettings> GetAsync(CancellationToken ct);
}

/// <summary>The signing provider is unreachable, rejected the call, or is not configured. The message is safe to show to an admin.</summary>
public class DocumentSigningException : Exception
{
    public DocumentSigningException(string message) : base(message) { }
    public DocumentSigningException(string message, Exception inner) : base(message, inner) { }
}
