using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using LodgingOps.Application.Abstractions;

namespace LodgingOps.Signing.DocuSign;

/// <summary>
/// <see cref="IDocumentSigningProvider"/> for the DocuSign eSignature REST API v2.1 (https://developers.docusign.com/docs/esign-rest-api/).
/// A document is an envelope. DocuSign has no template variables: everything the app fills is a field ("tab") that belongs to a
/// recipient role and is found by its Data Label.
/// </summary>
/// <param name="options">Reads the credentials; called for every request so that a change on the Settings page needs no restart.</param>
public sealed class DocuSignSigningProvider(HttpClient http, DocuSignAuthenticator authenticator, Func<CancellationToken, Task<DocuSignOptions>> options, TimeProvider time) : IDocumentSigningProvider
{
    private const int PageSize = 100;
    private const int MaxTemplatePages = 20;
    private const int MaxSubjectLength = 100;
    private const int DocumentListDays = 365;

    public string Name => "DocuSign";

    /// <summary>DocuSign's API rules allow one status check per envelope every 15 minutes.</summary>
    public TimeSpan StatusCheckInterval => TimeSpan.FromMinutes(16);

    public async Task<IReadOnlyList<string>> MissingCredentialsAsync(CancellationToken ct) => (await options(ct)).Missing();

    public async Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct)
    {
        var templates = new List<SigningTemplate>();
        for (var number = 0; number < MaxTemplatePages; number++)
        {
            var page = await GetAsync<TemplateList>($"templates?count={PageSize}&start_position={number * PageSize}&order_by=name", ct);
            var items = page.EnvelopeTemplates ?? [];
            templates.AddRange(items.Select(t => new SigningTemplate(t.TemplateId, string.IsNullOrWhiteSpace(t.Name) ? t.TemplateId : t.Name)));
            if (items.Count < PageSize) break;
        }
        return templates;
    }

    public async Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct)
    {
        Require(templateId, "template");
        var template = await GetAsync<TemplateItem>($"templates/{Uri.EscapeDataString(templateId)}", ct);
        var signers = await GetTemplateSignersAsync(templateId, ct);

        var fields = signers.SelectMany(s => Fields(s).Select(f => f.Field)).ToList();
        var fillable = fields.Where(f => f.Fillable).ToList();
        return new SigningTemplateDetails(
            template.TemplateId ?? templateId,
            string.IsNullOrWhiteSpace(template.Name) ? templateId : template.Name,
            signers.Select(s => s.RoleName).OfType<string>().Where(r => r.Length > 0).Distinct().ToList(),
            [],
            fillable.Select(f => f.Name).Distinct().ToList(),
            BooleanFields: fillable.Where(f => f.Type == "checkbox").Select(f => f.Name).Distinct().ToList(),
            FieldDetails: fields.DistinctBy(f => (f.Name, f.Type, f.Role)).ToList());
    }

    public async Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct)
    {
        var from = time.GetUtcNow().AddDays(-DocumentListDays).ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
        var url = $"envelopes?from_date={Uri.EscapeDataString(from)}&count={PageSize}&order_by=last_modified&order=desc";
        if (!string.IsNullOrWhiteSpace(search)) url += "&search_text=" + Uri.EscapeDataString(search.Trim());
        var envelopes = (await GetAsync<EnvelopeList>(url, ct)).Envelopes ?? [];
        var webHost = (await options(ct)).WebHost;
        return envelopes.Select(e => ToDocument(e, webHost)).ToList();
    }

    public async Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct)
    {
        Require(documentId, "document");
        return ToDocument(await GetAsync<EnvelopeItem>($"envelopes/{Uri.EscapeDataString(documentId)}", ct), (await options(ct)).WebHost);
    }

    /// <summary>
    /// Moves a draft envelope to the recycle bin. Doing that to an envelope that is out for signature would void it, so anything
    /// but a draft is refused.
    /// </summary>
    public async Task ArchiveDocumentAsync(string documentId, CancellationToken ct)
    {
        Require(documentId, "document");
        using (var found = await SendAsync(HttpMethod.Get, $"envelopes/{Uri.EscapeDataString(documentId)}", null, ct))
        {
            if (found.StatusCode == HttpStatusCode.NotFound) return;
            if (!found.IsSuccessStatusCode)
            {
                var (code, message) = await DescribeFailureAsync(found, ct);
                if (code == "ENVELOPE_DOES_NOT_EXIST") return;
                throw new DocumentSigningException(message);
            }
            var status = (await ReadAsync<EnvelopeItem>(found, ct)).Status?.ToLowerInvariant();
            if (status == "deleted") return;
            if (status != "created")
                throw new DocumentSigningException($"This envelope is no longer a draft in DocuSign (it is {status ?? "in an unknown state"}), so it was not removed. Void it in DocuSign first if it should not be signed.");
        }

        using var response = await SendAsync(HttpMethod.Put, "folders/recyclebin", new MoveEnvelopesBody([documentId]), ct);
        if (!response.IsSuccessStatusCode) throw new DocumentSigningException((await DescribeFailureAsync(response, ct)).Message);
    }

    public async Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct)
    {
        Require(request.TemplateId, "template");

        // A template role left out of the request is dropped from the envelope, so every role is sent: the app's recipients with
        // their name and email, the others as the template has them. Fields go with the role that owns them.
        var roles = (await GetTemplateSignersAsync(request.TemplateId, ct))
            .Where(s => !string.IsNullOrWhiteSpace(s.RoleName))
            .Select(s =>
            {
                var person = request.Recipients.FirstOrDefault(r => string.Equals(r.Role, s.RoleName, StringComparison.OrdinalIgnoreCase));
                var name = person is null ? s.Name : string.Join(' ', new[] { person.FirstName, person.LastName }.Where(n => !string.IsNullOrWhiteSpace(n)));
                return new TemplateRoleBody(s.RoleName!, NullIfBlank(person?.Email ?? s.Email), NullIfBlank(name) ?? person?.Email, FillTabs(s, request));
            }).ToList();

        var subject = request.Name.Length > MaxSubjectLength ? request.Name[..MaxSubjectLength] : request.Name;
        using var response = await SendAsync(HttpMethod.Post, "envelopes", new CreateEnvelopeBody(request.TemplateId, "created", subject, roles), ct);
        if (!response.IsSuccessStatusCode) throw new DocumentSigningException((await DescribeFailureAsync(response, ct)).Message);
        var created = await ReadAsync<EnvelopeItem>(response, ct);
        return ToDocument(created with { EmailSubject = created.EmailSubject ?? subject }, (await options(ct)).WebHost);
    }

    // ---- Fields -------------------------------------------------------------------------------------------------------------

    /// <summary>Tab collections that take typed text, with the type shown to admins.</summary>
    private static readonly (string Collection, string Type)[] TextCollections =
        [("textTabs", "text"), ("numberTabs", "number"), ("numericalTabs", "number"), ("dateTabs", "date"), ("emailTabs", "email"), ("zipTabs", "zip")];

    /// <summary>Tabs the signer or DocuSign completes; listed so an admin sees them, never filled.</summary>
    private static readonly (string Collection, string Type)[] SignerCollections =
        [("signHereTabs", "signature"), ("initialHereTabs", "initials"), ("dateSignedTabs", "date signed"), ("fullNameTabs", "full name"),
         ("firstNameTabs", "first name"), ("lastNameTabs", "last name"), ("emailAddressTabs", "email address"), ("titleTabs", "title"),
         ("companyTabs", "company"), ("signerAttachmentTabs", "attachment"), ("ssnTabs", "ssn"), ("formulaTabs", "formula")];

    private sealed record RoleField(SigningTemplateField Field, string Collection, JsonElement Tab);

    private static IEnumerable<RoleField> Fields(SignerItem signer)
    {
        foreach (var (collection, type) in TextCollections)
            foreach (var tab in Tabs(signer, collection))
                if (Text(tab, "tabLabel") is { } label)
                    yield return new(new(label, type, signer.RoleName, HasDefault: Text(tab, "value") is not null), collection, tab);

        foreach (var tab in Tabs(signer, "checkboxTabs"))
            if (Text(tab, "tabLabel") is { } label)
                yield return new(new(label, "checkbox", signer.RoleName, HasDefault: IsTrue(Text(tab, "selected"))), "checkboxTabs", tab);

        foreach (var tab in Tabs(signer, "listTabs"))
            if (Text(tab, "tabLabel") is { } label)
                yield return new(new(label, "dropdown", signer.RoleName, HasDefault: Text(tab, "value") is not null,
                    Options: Items(tab, "listItems").Select(i => Text(i, "text") ?? Text(i, "value")).OfType<string>().ToList()), "listTabs", tab);

        foreach (var tab in Tabs(signer, "radioGroupTabs"))
            if (Text(tab, "groupName") is { } group)
                yield return new(new(group, "radio", signer.RoleName, HasDefault: Items(tab, "radios").Any(r => IsTrue(Text(r, "selected"))),
                    Options: Items(tab, "radios").Select(r => Text(r, "value")).OfType<string>().ToList()), "radioGroupTabs", tab);

        foreach (var (collection, type) in SignerCollections)
            foreach (var tab in Tabs(signer, collection))
                yield return new(new(Text(tab, "tabLabel") ?? type, type, signer.RoleName, Fillable: false), collection, tab);
    }

    /// <summary>The role's tabs that have a value, grouped by collection; null when there are none (an empty object could clear the template's own tabs).</summary>
    private static Dictionary<string, List<object>>? FillTabs(SignerItem signer, CreateSigningDocumentRequest request)
    {
        var filled = new Dictionary<string, List<object>>();
        foreach (var (field, collection, tab) in Fields(signer).Where(f => f.Field.Fillable).DistinctBy(f => (f.Collection, f.Field.Name)))
        {
            if (request.Fields?.TryGetValue(field.Name, out var value) != true || value is null) continue;
            object? body = collection switch
            {
                "checkboxTabs" => new { tabLabel = field.Name, selected = IsTrue(value) ? "true" : "false" },
                // A choice is sent as the option's own value; text that is not one of the options is left for the signer.
                "listTabs" => Items(tab, "listItems").FirstOrDefault(i => Same(Text(i, "text"), value) || Same(Text(i, "value"), value)) is { ValueKind: JsonValueKind.Object } item
                    ? new { tabLabel = field.Name, value = Text(item, "value") ?? Text(item, "text") } : null,
                "radioGroupTabs" => Items(tab, "radios").FirstOrDefault(r => Same(Text(r, "value"), value)) is { ValueKind: JsonValueKind.Object } radio
                    ? new { groupName = field.Name, radios = new[] { new { value = Text(radio, "value"), selected = "true" } } } : null,
                _ => new { tabLabel = field.Name, value },
            };
            if (body is null) continue;
            if (!filled.TryGetValue(collection, out var list)) filled[collection] = list = [];
            list.Add(body);
        }
        return filled.Count == 0 ? null : filled;
    }

    private static IEnumerable<JsonElement> Tabs(SignerItem signer, string collection) => signer.Tabs is { } tabs ? Items(tabs, collection) : [];

    private static IEnumerable<JsonElement> Items(JsonElement parent, string property) =>
        parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(property, out var items) && items.ValueKind == JsonValueKind.Array
            ? items.EnumerateArray().Where(i => i.ValueKind == JsonValueKind.Object) : [];

    private static string? Text(JsonElement item, string property) =>
        item.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? NullIfBlank(value.GetString()) : null;

    private static bool Same(string? a, string b) => a is not null && string.Equals(a.Trim(), b.Trim(), StringComparison.OrdinalIgnoreCase);
    private static bool IsTrue(string? value) => value?.Trim().ToLowerInvariant() is "true" or "yes" or "x" or "1";
    private static string? NullIfBlank(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

    // ---- Calls --------------------------------------------------------------------------------------------------------------

    private async Task<List<SignerItem>> GetTemplateSignersAsync(string templateId, CancellationToken ct) =>
        (await GetAsync<RecipientList>($"templates/{Uri.EscapeDataString(templateId)}/recipients?include_tabs=true", ct)).Signers ?? [];

    private static SigningDocument ToDocument(EnvelopeItem e, string webHost) => new(
        e.EnvelopeId,
        string.IsNullOrWhiteSpace(e.EmailSubject) ? e.EnvelopeId : e.EmailSubject,
        // The app's status words are the ones the grid already knows.
        (e.Status ?? string.Empty).ToLowerInvariant() switch
        {
            "created" => "draft",
            "delivered" => "viewed",
            "timedout" => "expired",
            var status => status,
        },
        $"https://{webHost}/send/documents/details/{Uri.EscapeDataString(e.EnvelopeId)}");

    private static void Require(string id, string what)
    {
        if (string.IsNullOrWhiteSpace(id)) throw new DocumentSigningException($"A {what} id is required.");
    }

    private async Task<T> GetAsync<T>(string url, CancellationToken ct)
    {
        using var response = await SendAsync(HttpMethod.Get, url, null, ct);
        if (!response.IsSuccessStatusCode) throw new DocumentSigningException((await DescribeFailureAsync(response, ct)).Message);
        return await ReadAsync<T>(response, ct);
    }

    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, object? body, CancellationToken ct)
    {
        var session = await authenticator.GetSessionAsync(http, await options(ct), ct);
        using var request = new HttpRequestMessage(method, new Uri(session.AccountBaseAddress, url));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        if (body is not null) request.Content = JsonContent.Create(body, options: Json);
        try
        {
            var response = await http.SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.Unauthorized) authenticator.Reset();
            return response;
        }
        catch (HttpRequestException ex) { throw new DocumentSigningException("Unable to reach DocuSign.", ex); }
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response, CancellationToken ct)
    {
        try { return await response.Content.ReadFromJsonAsync<T>(Json, ct) ?? throw new DocumentSigningException("DocuSign returned an empty response."); }
        catch (Exception ex) when (ex is JsonException or NotSupportedException) { throw new DocumentSigningException("DocuSign returned a response that could not be read.", ex); }
    }

    /// <summary>DocuSign errors look like <c>{"errorCode":"...","message":"..."}</c>; credentials are never part of the message.</summary>
    private static async Task<(string? Code, string Message)> DescribeFailureAsync(HttpResponseMessage response, CancellationToken ct)
    {
        ErrorItem? error = null;
        try { error = await response.Content.ReadFromJsonAsync<ErrorItem>(Json, ct); }
        catch (Exception ex) when (ex is JsonException or NotSupportedException) { }

        var limited = response.StatusCode == HttpStatusCode.TooManyRequests || error?.ErrorCode?.Contains("LIMIT_EXCEEDED", StringComparison.OrdinalIgnoreCase) == true;
        var prefix = limited ? "DocuSign rate limit reached; try again later" : (int)response.StatusCode switch
        {
            401 or 403 => "DocuSign refused access",
            404 => "DocuSign could not find that template or envelope",
            var status => $"DocuSign returned an error ({status})",
        };
        return (error?.ErrorCode, string.IsNullOrWhiteSpace(error?.Message) ? prefix + "." : $"{prefix}: {error.Message}");
    }

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    private sealed record TemplateList(List<TemplateListItem>? EnvelopeTemplates);
    private sealed record TemplateListItem(string TemplateId, string? Name);
    private sealed record TemplateItem(string? TemplateId, string? Name);
    private sealed record RecipientList(List<SignerItem>? Signers);
    private sealed record SignerItem(string? RoleName, string? Name, string? Email, JsonElement? Tabs);
    private sealed record EnvelopeList(List<EnvelopeItem>? Envelopes);
    private sealed record EnvelopeItem(string EnvelopeId, string? EmailSubject, string? Status);
    private sealed record ErrorItem(string? ErrorCode, string? Message);

    private sealed record CreateEnvelopeBody(string TemplateId, string Status, string EmailSubject, List<TemplateRoleBody> TemplateRoles);
    private sealed record TemplateRoleBody(string RoleName, string? Email, string? Name, Dictionary<string, List<object>>? Tabs);
    private sealed record MoveEnvelopesBody(List<string> EnvelopeIds);
}
