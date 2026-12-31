using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using LodgingOps.Application.Abstractions;

namespace LodgingOps.Signing.PandaDoc;

/// <summary>
/// <see cref="IDocumentSigningProvider"/> for PandaDoc's public REST API (https://developers.pandadoc.com).
/// The API key is read from <see cref="IDocumentSigningSettings"/> on every call, so changing it needs no restart.
/// </summary>
public sealed class PandaDocSigningProvider : IDocumentSigningProvider
{
    public static readonly Uri ApiBaseAddress = new("https://api.pandadoc.com/public/v1/");
    private const string AppDocumentUrl = "https://app.pandadoc.com/a/#/documents/";
    private const int PageSize = 100;
    private const int MaxTemplatePages = 20;

    private readonly HttpClient _http;
    private readonly IDocumentSigningSettings _settings;

    public PandaDocSigningProvider(HttpClient http, IDocumentSigningSettings settings)
    {
        _http = http;
        _settings = settings;
        _http.BaseAddress ??= ApiBaseAddress;
    }

    public string Name => "PandaDoc";

    public async Task<IReadOnlyList<string>> MissingCredentialsAsync(CancellationToken ct) =>
        string.IsNullOrWhiteSpace((await _settings.GetForAsync(Name, ct)).ApiKey) ? ["PandaDoc API key (DocumentSigning--ApiKey)"] : [];

    /// <summary>The link that opens a document in the PandaDoc web app.</summary>
    public static string WebUrl(string documentId) => AppDocumentUrl + Uri.EscapeDataString(documentId);

    public async Task<IReadOnlyList<SigningTemplate>> ListTemplatesAsync(CancellationToken ct)
    {
        // PandaDoc returns at most 100 a page and no total, so a page that is not full is the last one.
        var templates = new List<SigningTemplate>();
        for (var number = 1; number <= MaxTemplatePages; number++)
        {
            var url = $"templates?count={PageSize}" + (number > 1 ? $"&page={number}" : string.Empty);
            var results = (await SendAsync<ListResponse<TemplateItem>>(HttpMethod.Get, url, null, ct)).Results ?? [];
            templates.AddRange(results.Select(t => new SigningTemplate(t.Id, t.Name ?? t.Id)));
            if (results.Count < PageSize) break;
        }
        return templates;
    }

    public async Task<SigningTemplateDetails> GetTemplateDetailsAsync(string templateId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(templateId)) throw new DocumentSigningException("A template id is required.");
        var t = await SendAsync<TemplateDetailsItem>(HttpMethod.Get, $"templates/{Uri.EscapeDataString(templateId)}/details", null, ct);
        static IReadOnlyList<string> Names(IEnumerable<NamedItem>? items) =>
            (items ?? []).Select(i => i.Name).Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n!).Distinct().ToList();
        static bool HasValue(NamedItem i) => i.Value is { ValueKind: JsonValueKind.String } v && !string.IsNullOrWhiteSpace(v.GetString());
        var defaulted = Names((t.Tokens ?? []).Where(HasValue));
        // PandaDoc fills a field only by its merge field name (sending the field id or display name does nothing), so a field with no merge field
        // cannot be filled by the app and is reported as unlinked. Signature, date and text fields belong to the signers and are left out.
        static string? FieldKey(NamedItem i) => string.IsNullOrWhiteSpace(i.MergeField) ? null : i.MergeField;
        static bool Fillable(NamedItem i) => !(i.Type is { } ty && (ty.Equals("signature", StringComparison.OrdinalIgnoreCase)
            || ty.Equals("date", StringComparison.OrdinalIgnoreCase) || ty.Equals("text", StringComparison.OrdinalIgnoreCase)));
        static IReadOnlyList<string> Keys(IEnumerable<NamedItem> items) =>
            items.Select(FieldKey).Where(k => !string.IsNullOrWhiteSpace(k)).Select(k => k!).Distinct().ToList();
        var fillable = (t.Fields ?? []).Where(Fillable).ToList();
        var booleans = Keys(fillable.Where(i => string.Equals(i.Type, "checkbox", StringComparison.OrdinalIgnoreCase)));
        var unlinked = fillable.Where(i => string.IsNullOrWhiteSpace(i.MergeField) && !string.IsNullOrWhiteSpace(i.FieldId)).Select(i => i.FieldId!).Distinct().ToList();
        return new SigningTemplateDetails(t.Id ?? templateId, t.Name ?? templateId, Names(t.Roles), Names(t.Tokens), Keys(fillable), defaulted, booleans, unlinked, Describe(t));
    }

    /// <summary>Every token and field for the template listing. A field is fillable on the same terms as above: a merge field name, and not one the signers complete.</summary>
    private static List<SigningTemplateField> Describe(TemplateDetailsItem t)
    {
        static bool HasValue(JsonElement? value) => value is { } v && (v.ValueKind is JsonValueKind.True or JsonValueKind.Number
            || v.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(v.GetString()));
        var tokens = (t.Tokens ?? []).Where(i => !string.IsNullOrWhiteSpace(i.Name)).DistinctBy(i => i.Name)
            .Select(i => new SigningTemplateField(i.Name!, "token", HasDefault: HasValue(i.Value)));
        var fields = (t.Fields ?? []).Select(i => (Item: i, Key: new[] { i.MergeField, i.FieldId, i.Name }.FirstOrDefault(k => !string.IsNullOrWhiteSpace(k))))
            .Where(x => x.Key is not null)
            .Select(x => new SigningTemplateField(x.Key!, (x.Item.Type ?? "field").ToLowerInvariant(), x.Item.AssignedTo?.Name,
                !string.IsNullOrWhiteSpace(x.Item.MergeField) && x.Item.Type?.ToLowerInvariant() is not ("signature" or "date" or "text"
                    or "initials" or "stamp" or "collect_file" or "payment_details"), HasValue(x.Item.Value)));
        return [.. tokens, .. fields];
    }

    public async Task<IReadOnlyList<SigningDocument>> ListDocumentsAsync(string? search, CancellationToken ct)
    {
        var url = $"documents?count={PageSize}&order_by=-date_modified";
        if (!string.IsNullOrWhiteSpace(search)) url += "&q=" + Uri.EscapeDataString(search.Trim());
        var page = await SendAsync<ListResponse<DocumentItem>>(HttpMethod.Get, url, null, ct);
        return (page.Results ?? []).Select(ToDocument).ToList();
    }

    public async Task<SigningDocument> GetDocumentAsync(string documentId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(documentId)) throw new DocumentSigningException("A document id is required.");
        var item = await SendAsync<DocumentItem>(HttpMethod.Get, $"documents/{Uri.EscapeDataString(documentId)}", null, ct);
        return ToDocument(item);
    }

    /// <summary>PandaDoc has no separate archive call for a document; DELETE removes it from the account. A document that is already gone counts as done.</summary>
    public async Task ArchiveDocumentAsync(string documentId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(documentId)) throw new DocumentSigningException("A document id is required.");
        var settings = await _settings.GetForAsync(Name, ct);
        if (string.IsNullOrWhiteSpace(settings.ApiKey))
            throw new DocumentSigningException("The Document Signing API key has not been set.");

        using var request = new HttpRequestMessage(HttpMethod.Delete, $"documents/{Uri.EscapeDataString(documentId)}");
        request.Headers.Authorization = new AuthenticationHeaderValue("API-Key", settings.ApiKey);
        HttpResponseMessage response;
        try { response = await _http.SendAsync(request, ct); }
        catch (HttpRequestException ex) { throw new DocumentSigningException("Unable to reach PandaDoc.", ex); }

        using (response)
        {
            if (response.StatusCode == System.Net.HttpStatusCode.NotFound) return;
            if (!response.IsSuccessStatusCode) throw new DocumentSigningException(await DescribeFailureAsync(response, ct));
        }
    }

    public async Task<SigningDocument> CreateDocumentFromTemplateAsync(CreateSigningDocumentRequest request, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.TemplateId)) throw new DocumentSigningException("A template id is required.");

        var body = new CreateDocumentBody(
            request.Name,
            request.TemplateId,
            request.Recipients.Select(r => new RecipientBody(r.Email, r.FirstName, r.LastName, r.Role)).ToList(),
            request.Tokens.Select(t => new TokenBody(t.Key, t.Value)).ToList(),
            request.Fields is { Count: > 0 } ? request.Fields.ToDictionary(x => x.Key, x => new FieldBody(request.BooleanFields?.Contains(x.Key) == true ? IsTrue(x.Value) : x.Value)) : null);

        var item = await SendAsync<DocumentItem>(HttpMethod.Post, "documents", body, ct);
        return ToDocument(item);
    }

    private static SigningDocument ToDocument(DocumentItem d) =>
        new(d.Id, d.Name ?? d.Id, d.Status ?? string.Empty, WebUrl(d.Id));

    private async Task<T> SendAsync<T>(HttpMethod method, string url, object? body, CancellationToken ct)
    {
        var settings = await _settings.GetForAsync(Name, ct);
        if (string.IsNullOrWhiteSpace(settings.ApiKey))
            throw new DocumentSigningException("The Document Signing API key has not been set.");

        using var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("API-Key", settings.ApiKey);
        if (body is not null) request.Content = JsonContent.Create(body, options: Json);

        HttpResponseMessage response;
        try
        {
            response = await _http.SendAsync(request, ct);
        }
        catch (HttpRequestException ex)
        {
            throw new DocumentSigningException("Unable to reach PandaDoc.", ex);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
                throw new DocumentSigningException(await DescribeFailureAsync(response, ct));

            try
            {
                return await response.Content.ReadFromJsonAsync<T>(Json, ct)
                    ?? throw new DocumentSigningException("PandaDoc returned an empty response.");
            }
            catch (JsonException ex)
            {
                throw new DocumentSigningException("PandaDoc returned a response that could not be read.", ex);
            }
        }
    }

    /// <summary>PandaDoc errors look like <c>{"type":"...","detail":"..."}</c>; the API key is never part of the message.</summary>
    private static async Task<string> DescribeFailureAsync(HttpResponseMessage response, CancellationToken ct)
    {
        var status = (int)response.StatusCode;
        var prefix = status switch
        {
            401 or 403 => "PandaDoc rejected the API key",
            404 => "PandaDoc could not find that template or document",
            429 => "PandaDoc rate limit reached; try again shortly",
            _ => $"PandaDoc returned an error ({status})",
        };

        try
        {
            var error = await response.Content.ReadFromJsonAsync<ErrorBody>(Json, ct);
            var detail = error?.Detail ?? error?.Info?.Message;
            if (!string.IsNullOrWhiteSpace(detail)) return $"{prefix}: {detail}";
        }
        catch (JsonException) { }
        return prefix + ".";
    }

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private sealed record ListResponse<T>(List<T>? Results);
    private sealed record TemplateItem(string Id, string? Name);
    private sealed record NamedItem(string? Name, JsonElement? Value = null, string? Type = null,
        [property: System.Text.Json.Serialization.JsonPropertyName("field_id")] string? FieldId = null,
        [property: System.Text.Json.Serialization.JsonPropertyName("merge_field")] string? MergeField = null,
        [property: JsonPropertyName("assigned_to")] AssignedToItem? AssignedTo = null);
    private sealed record AssignedToItem(string? Name);
    private sealed record TemplateDetailsItem(string? Id, string? Name, List<NamedItem>? Roles, List<NamedItem>? Tokens, List<NamedItem>? Fields);
    private sealed record DocumentItem(string Id, string? Name, string? Status);
    private sealed record ErrorBody(string? Detail, ErrorInfo? Info);
    private sealed record ErrorInfo(string? Message);

    private sealed record CreateDocumentBody(
        string Name,
        [property: JsonPropertyName("template_uuid")] string TemplateUuid,
        List<RecipientBody> Recipients,
        List<TokenBody> Tokens,
        Dictionary<string, FieldBody>? Fields);
    private sealed record RecipientBody(
        string Email,
        [property: JsonPropertyName("first_name")] string? FirstName,
        [property: JsonPropertyName("last_name")] string? LastName,
        string Role);

    private sealed record TokenBody(string Name, string Value);
    private sealed record FieldBody(object Value);

    private static bool IsTrue(string value) => value.Trim().ToLowerInvariant() is "true" or "yes" or "x" or "1";

}
