using System.Buffers.Text;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using LodgingOps.Application.Abstractions;
using LodgingOps.Signing.DocuSign;

namespace LodgingOps.Tests;

/// <summary>The DocuSign library against a stand-in for DocuSign's sign-in and REST endpoints.</summary>
public class DocuSignSigningProviderTests
{
    // Made for each run; no key is ever stored in the repository.
    private static readonly RSA Key = RSA.Create(2048);

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 31, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class FakeDocuSign : HttpMessageHandler
    {
        public List<(HttpMethod Method, Uri Url, string Body, string? Auth)> Calls { get; } = [];
        public Func<HttpMethod, string, HttpResponseMessage> Api { get; set; } = (_, _) => Json("{}");
        public HttpResponseMessage? TokenResponse { get; set; }
        public string BaseUri { get; set; } = "https://demo.docusign.net";
        public IEnumerable<(HttpMethod Method, Uri Url, string Body, string? Auth)> ApiCalls => Calls.Where(c => !c.Url.AbsolutePath.StartsWith("/oauth"));

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Calls.Add((request.Method, request.RequestUri!, request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct), request.Headers.Authorization?.ToString()));
            return request.RequestUri!.AbsolutePath switch
            {
                "/oauth/token" => TokenResponse ?? Json("""{"access_token":"tok","token_type":"Bearer","expires_in":3600}"""),
                "/oauth/userinfo" => Json($$"""{"accounts":[{"account_id":"other","is_default":false,"base_uri":"https://eu.docusign.net"},{"account_id":"acc-1","is_default":true,"base_uri":"{{BaseUri}}"}]}"""),
                _ => Api(request.Method, request.RequestUri.PathAndQuery),
            };
        }
    }

    private static HttpResponseMessage Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    private static DocuSignOptions Options(string environment = "", string accountId = "", string? key = null) =>
        new(environment, "int-key", "user-1", accountId, key ?? Key.ExportRSAPrivateKeyPem());

    private static DocuSignSigningProvider Provider(FakeDocuSign api, DocuSignOptions? options = null, Clock? clock = null, DocuSignAuthenticator? auth = null)
    {
        clock ??= new Clock();
        options ??= Options();
        return new(new HttpClient(api), auth ?? new DocuSignAuthenticator(clock), _ => Task.FromResult(options), clock);
    }

    private const string Recipients = """
        {"signers":[
          {"roleName":"Hotel","recipientId":"1","tabs":{
            "textTabs":[{"tabLabel":"HotelName"},{"tabLabel":"HotelName"},{"tabLabel":"Phone","value":"555"}],
            "checkboxTabs":[{"tabLabel":"DirectBilling","selected":"false"}],
            "listTabs":[{"tabLabel":"TaxStatus","listItems":[{"text":"tax exempt","value":"exempt"},{"text":"plus tax","value":"plus"}]}],
            "radioGroupTabs":[{"groupName":"Pets","radios":[{"value":"Yes"},{"value":"No"}]}],
            "signHereTabs":[{"tabLabel":"Sign"}]}},
          {"roleName":"Organization","name":"Lodging Desk","email":"desk@example.org","tabs":{"textTabs":[{"tabLabel":"Total"}]}}]}
        """;

    [Fact]
    public async Task Signs_in_with_a_signed_assertion_and_calls_the_accounts_own_address()
    {
        var api = new FakeDocuSign { Api = (_, _) => Json("""{"envelopeTemplates":[{"templateId":"t1","name":"Contract"},{"templateId":"t2"}]}""") };

        var templates = await Provider(api).ListTemplatesAsync(default);

        Assert.Equal([new SigningTemplate("t1", "Contract"), new SigningTemplate("t2", "t2")], templates);
        Assert.Equal("https://account-d.docusign.com/oauth/token", api.Calls[0].Url.ToString());
        var assertion = Uri.UnescapeDataString(api.Calls[0].Body.Split('&').Single(p => p.StartsWith("assertion="))["assertion=".Length..]).Split('.');
        Assert.True(Key.VerifyData(Encoding.ASCII.GetBytes($"{assertion[0]}.{assertion[1]}"), Base64Url.DecodeFromChars(assertion[2]), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1));
        using var claims = JsonDocument.Parse(Base64Url.DecodeFromChars(assertion[1]));
        Assert.Equal("int-key", claims.RootElement.GetProperty("iss").GetString());
        Assert.Equal("user-1", claims.RootElement.GetProperty("sub").GetString());
        Assert.Equal("account-d.docusign.com", claims.RootElement.GetProperty("aud").GetString());
        Assert.Equal("signature impersonation", claims.RootElement.GetProperty("scope").GetString());
        var call = Assert.Single(api.ApiCalls);
        Assert.StartsWith("https://demo.docusign.net/restapi/v2.1/accounts/acc-1/templates?count=100", call.Url.ToString());
        Assert.Equal("Bearer tok", call.Auth);
    }

    [Fact]
    public async Task Production_and_a_chosen_account_are_honoured()
    {
        var api = new FakeDocuSign();

        await Provider(api, Options("production", "OTHER")).ListTemplatesAsync(default);

        Assert.Equal("account.docusign.com", api.Calls[0].Url.Host);
        Assert.StartsWith("https://eu.docusign.net/restapi/v2.1/accounts/other/", Assert.Single(api.ApiCalls).Url.ToString());
    }

    [Fact]
    public async Task The_sign_in_is_shared_until_shortly_before_it_expires_or_is_refused()
    {
        var clock = new Clock();
        var auth = new DocuSignAuthenticator(clock);
        var api = new FakeDocuSign();
        int SignIns() => api.Calls.Count(c => c.Url.AbsolutePath == "/oauth/token");
        var options = Options();

        await Provider(api, options, clock, auth).ListTemplatesAsync(default);
        await Provider(api, options, clock, auth).ListTemplatesAsync(default);
        Assert.Equal(1, SignIns());

        clock.Now += TimeSpan.FromMinutes(55);
        await Provider(api, options, clock, auth).ListTemplatesAsync(default);
        Assert.Equal(2, SignIns());

        api.Api = (_, _) => Json("{}", HttpStatusCode.Unauthorized);
        await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(api, options, clock, auth).ListTemplatesAsync(default));
        api.Api = (_, _) => Json("{}");
        await Provider(api, options, clock, auth).ListTemplatesAsync(default);
        Assert.Equal(3, SignIns());
    }

    [Fact]
    public async Task Missing_credentials_are_named_and_nothing_is_sent()
    {
        var api = new FakeDocuSign();
        var provider = Provider(api, new DocuSignOptions("", "", "", "", ""));

        Assert.Equal(3, (await provider.MissingCredentialsAsync(default)).Count);
        var ex = await Assert.ThrowsAsync<DocumentSigningException>(() => provider.ListTemplatesAsync(default));

        Assert.Contains("DocuSign private key", ex.Message);
        Assert.Empty(api.Calls);
        Assert.Empty(await Provider(api).MissingCredentialsAsync(default)); // the account id is optional
    }

    [Fact]
    public async Task A_bad_private_key_is_reported_without_repeating_it_and_the_options_never_print_it()
    {
        var ex = await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(new FakeDocuSign(), Options(key: "super-secret")).ListTemplatesAsync(default));

        Assert.Contains("private key could not be read", ex.Message);
        Assert.DoesNotContain("super-secret", ex.ToString());
        Assert.DoesNotContain("super-secret", Options(key: "super-secret").ToString());
    }

    [Fact]
    public async Task A_private_key_saved_on_one_line_works() =>
        Assert.Empty(await Provider(new FakeDocuSign(), Options(key: Key.ExportRSAPrivateKeyPem().Replace("\n", "\\n"))).ListTemplatesAsync(default));

    [Theory]
    [InlineData("consent_required", "consent")]
    [InlineData("invalid_grant", "integration key")]
    public async Task A_refused_sign_in_says_what_to_do(string error, string expected)
    {
        var api = new FakeDocuSign { TokenResponse = Json($$"""{"error":"{{error}}"}""", HttpStatusCode.BadRequest) };

        Assert.Contains(expected, (await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(api).ListTemplatesAsync(default))).Message);
    }

    [Theory]
    [InlineData("https://evil.example")]
    [InlineData("http://demo.docusign.net")]
    public async Task The_token_is_never_sent_to_an_address_that_is_not_docusigns(string baseUri)
    {
        var api = new FakeDocuSign { BaseUri = baseUri };

        await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(api).ListTemplatesAsync(default));

        Assert.Empty(api.ApiCalls);
    }

    [Fact]
    public async Task Every_page_of_templates_is_read()
    {
        static string Page(int count) => $$"""{"envelopeTemplates":[{{string.Join(",", Enumerable.Range(0, count).Select(i => $$"""{"templateId":"t{{i}}"}"""))}}]}""";
        var api = new FakeDocuSign { Api = (_, url) => Json(Page(url.Contains("start_position=0") ? 100 : 5)) };

        Assert.Equal(105, (await Provider(api).ListTemplatesAsync(default)).Count);
        Assert.Contains("start_position=100", api.ApiCalls.Last().Url.Query);
    }

    [Fact]
    public async Task Template_details_list_each_roles_fields_and_which_can_be_filled()
    {
        var api = new FakeDocuSign { Api = (_, url) => Json(url.Contains("/recipients") ? Recipients : """{"templateId":"t1","name":"Contract"}""") };

        var details = await Provider(api).GetTemplateDetailsAsync("t1", default);

        Assert.Equal("Contract", details.Name);
        Assert.Equal(["Hotel", "Organization"], details.Roles);
        Assert.Empty(details.Tokens);
        Assert.Equal(["HotelName", "Phone", "DirectBilling", "TaxStatus", "Pets", "Total"], details.Fields);
        Assert.Equal(["DirectBilling"], details.BooleanFields);
        var fields = details.FieldDetails!.ToDictionary(f => f.Name);
        Assert.Equal(["tax exempt", "plus tax"], fields["TaxStatus"].Options);
        Assert.Equal(["Yes", "No"], fields["Pets"].Options);
        Assert.True(fields["Phone"].HasDefault);
        Assert.False(fields["Sign"].Fillable);
        Assert.Equal("Organization", fields["Total"].Role);
    }

    [Fact]
    public async Task Creating_makes_a_draft_with_every_role_and_each_value_on_the_role_that_owns_the_field()
    {
        var api = new FakeDocuSign
        {
            Api = (method, _) => method == HttpMethod.Post ? Json("""{"envelopeId":"e1","status":"created"}""", HttpStatusCode.Created) : Json(Recipients),
        };

        var created = await Provider(api).CreateDocumentFromTemplateAsync(new CreateSigningDocumentRequest("t1", new string('n', 120),
            [new SigningRecipient("pat@hotel.com", "Pat", "Lee", "hotel")], new Dictionary<string, string>(),
            new Dictionary<string, string> { ["HotelName"] = "Inn", ["DirectBilling"] = "Yes", ["TaxStatus"] = "Plus Tax", ["Pets"] = "No", ["Total"] = "10.00" }), default);

        Assert.Equal("draft", created.Status);
        Assert.Contains("e1", created.WebUrl); // removing the document finds its link by the id
        using var body = JsonDocument.Parse(api.ApiCalls.Last().Body);
        var root = body.RootElement;
        Assert.Equal("created", root.GetProperty("status").GetString()); // never sent for signature
        Assert.Equal(100, root.GetProperty("emailSubject").GetString()!.Length);
        var hotel = root.GetProperty("templateRoles")[0];
        Assert.Equal("Hotel", hotel.GetProperty("roleName").GetString());
        Assert.Equal("pat@hotel.com", hotel.GetProperty("email").GetString());
        Assert.Equal("Pat Lee", hotel.GetProperty("name").GetString());
        var tabs = hotel.GetProperty("tabs");
        var text = Assert.Single(tabs.GetProperty("textTabs").EnumerateArray()); // no value for Phone, so the template keeps its own
        Assert.Equal("Inn", text.GetProperty("value").GetString());
        Assert.Equal("true", tabs.GetProperty("checkboxTabs")[0].GetProperty("selected").GetString());
        Assert.Equal("plus", tabs.GetProperty("listTabs")[0].GetProperty("value").GetString());
        Assert.Equal("No", tabs.GetProperty("radioGroupTabs")[0].GetProperty("radios")[0].GetProperty("value").GetString());
        var organization = root.GetProperty("templateRoles")[1];
        Assert.Equal("desk@example.org", organization.GetProperty("email").GetString());
        Assert.Equal("10.00", organization.GetProperty("tabs").GetProperty("textTabs")[0].GetProperty("value").GetString());
    }

    [Fact]
    public async Task A_role_with_nothing_to_fill_sends_no_tabs_and_a_choice_that_is_not_an_option_is_left_out()
    {
        var api = new FakeDocuSign { Api = (method, _) => Json(method == HttpMethod.Post ? """{"envelopeId":"e1","status":"created"}""" : Recipients) };

        await Provider(api).CreateDocumentFromTemplateAsync(new CreateSigningDocumentRequest("t1", "Doc", [], new Dictionary<string, string>(),
            new Dictionary<string, string> { ["TaxStatus"] = "unknown" }), default);

        Assert.DoesNotContain("\"tabs\"", api.ApiCalls.Last().Body);
    }

    [Theory]
    [InlineData("created", "draft")]
    [InlineData("delivered", "viewed")]
    [InlineData("completed", "completed")]
    [InlineData("voided", "voided")]
    public async Task Statuses_use_the_words_the_grid_knows(string status, string expected)
    {
        var api = new FakeDocuSign { Api = (_, _) => Json($$"""{"envelopeId":"e1","emailSubject":"Doc","status":"{{status}}"}""") };

        Assert.Equal(expected, (await Provider(api).GetDocumentAsync("e1", default)).Status);
    }

    [Fact]
    public async Task Removing_moves_a_draft_to_the_recycle_bin()
    {
        var api = new FakeDocuSign { Api = (_, _) => Json("""{"envelopeId":"e1","status":"created"}""") };

        await Provider(api).ArchiveDocumentAsync("e1", default);

        var move = api.ApiCalls.Last();
        Assert.Equal(HttpMethod.Put, move.Method);
        Assert.EndsWith("/folders/recyclebin", move.Url.AbsolutePath);
        Assert.Equal("""{"envelopeIds":["e1"]}""", move.Body);
    }

    [Fact]
    public async Task Removing_refuses_an_envelope_out_for_signature_because_docusign_would_void_it()
    {
        var api = new FakeDocuSign { Api = (_, _) => Json("""{"envelopeId":"e1","status":"sent"}""") };

        await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(api).ArchiveDocumentAsync("e1", default));

        Assert.DoesNotContain(api.ApiCalls, c => c.Method == HttpMethod.Put);
    }

    [Fact]
    public async Task Removing_an_envelope_that_is_already_gone_is_fine()
    {
        await Provider(new FakeDocuSign { Api = (_, _) => Json("{}", HttpStatusCode.NotFound) }).ArchiveDocumentAsync("e1", default);
        await Provider(new FakeDocuSign { Api = (_, _) => Json("""{"errorCode":"ENVELOPE_DOES_NOT_EXIST","message":"x"}""", HttpStatusCode.BadRequest) }).ArchiveDocumentAsync("e1", default);
    }

    [Fact]
    public async Task Failures_are_readable_and_carry_no_token()
    {
        var api = new FakeDocuSign { Api = (_, _) => Json("""{"errorCode":"HOURLY_APIINVOCATION_LIMIT_EXCEEDED","message":"Too many."}""", HttpStatusCode.BadRequest) };

        var ex = await Assert.ThrowsAsync<DocumentSigningException>(() => Provider(api).ListTemplatesAsync(default));

        Assert.Equal("DocuSign rate limit reached; try again later: Too many.", ex.Message);
        Assert.DoesNotContain("tok", ex.Message);
    }

    [Fact]
    public async Task Documents_are_searched_within_the_last_year()
    {
        var api = new FakeDocuSign { Api = (_, _) => Json("""{"envelopes":[{"envelopeId":"e1","emailSubject":"Doc","status":"sent"}]}""") };

        Assert.Equal("Doc", Assert.Single(await Provider(api).ListDocumentsAsync("a b", default)).Name);
        Assert.Contains("from_date=2025-12-31", api.ApiCalls.Last().Url.Query);
        Assert.Contains("search_text=a%20b", api.ApiCalls.Last().Url.Query);
    }
}
