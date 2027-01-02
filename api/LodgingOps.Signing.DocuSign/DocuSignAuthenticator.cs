using System.Buffers.Text;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using LodgingOps.Application.Abstractions;

namespace LodgingOps.Signing.DocuSign;

/// <summary>A signed-in DocuSign session: the access token and the account's own API address.</summary>
public sealed record DocuSignSession(string AccessToken, Uri AccountBaseAddress, DateTimeOffset ExpiresAt);

/// <summary>
/// Signs in with JWT Grant (https://developers.docusign.com/platform/auth/jwt-get-token/) and finds the account's API address
/// from the user info endpoint. Register as a singleton: the session is shared until shortly before the token expires, because
/// DocuSign limits how often both calls may be made.
/// </summary>
public sealed class DocuSignAuthenticator(TimeProvider time)
{
    private static readonly TimeSpan TokenLifetime = TimeSpan.FromHours(1);
    private static readonly TimeSpan RenewBefore = TimeSpan.FromMinutes(10);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private (DocuSignOptions Options, DocuSignSession Session)? _current;

    public async Task<DocuSignSession> GetSessionAsync(HttpClient http, DocuSignOptions options, CancellationToken ct)
    {
        if (options.Missing() is { Count: > 0 } missing)
            throw new DocumentSigningException($"DocuSign is not set up. Missing: {string.Join(", ", missing)}.");

        await _gate.WaitAsync(ct);
        try
        {
            if (_current is { } c && c.Options == options && c.Session.ExpiresAt - RenewBefore > time.GetUtcNow()) return c.Session;
            var session = await SignInAsync(http, options, ct);
            _current = (options, session);
            return session;
        }
        finally { _gate.Release(); }
    }

    /// <summary>Forgets the session, so the next call signs in again (used when DocuSign refuses the token).</summary>
    public void Reset() => _current = null;

    private async Task<DocuSignSession> SignInAsync(HttpClient http, DocuSignOptions options, CancellationToken ct)
    {
        var now = time.GetUtcNow();
        using var tokenRequest = new HttpRequestMessage(HttpMethod.Post, $"https://{options.AuthHost}/oauth/token")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "urn:ietf:params:oauth:grant-type:jwt-bearer",
                ["assertion"] = CreateAssertion(options, now),
            }),
        };
        using var tokenResponse = await SendAsync(http, tokenRequest, ct);
        if (!tokenResponse.IsSuccessStatusCode) throw new DocumentSigningException(await DescribeSignInFailureAsync(tokenResponse, ct));
        var token = await ReadAsync<TokenItem>(tokenResponse, ct);
        if (string.IsNullOrWhiteSpace(token.AccessToken)) throw new DocumentSigningException("DocuSign sign-in returned no access token.");

        using var infoRequest = new HttpRequestMessage(HttpMethod.Get, $"https://{options.AuthHost}/oauth/userinfo");
        infoRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.AccessToken);
        using var infoResponse = await SendAsync(http, infoRequest, ct);
        if (!infoResponse.IsSuccessStatusCode) throw new DocumentSigningException($"DocuSign could not return the user's accounts ({(int)infoResponse.StatusCode}).");
        var accounts = (await ReadAsync<UserInfoItem>(infoResponse, ct)).Accounts ?? [];

        var account = string.IsNullOrWhiteSpace(options.AccountId)
            ? accounts.FirstOrDefault(a => a.IsDefault) ?? accounts.FirstOrDefault()
            : accounts.FirstOrDefault(a => string.Equals(a.AccountId, options.AccountId.Trim(), StringComparison.OrdinalIgnoreCase));
        if (account is null)
            throw new DocumentSigningException(accounts.Count == 0 ? "The DocuSign user has no account." : "The DocuSign user does not belong to the account ID that is set.");

        // The token is sent to this address, so accept only DocuSign's own.
        if (!Uri.TryCreate(account.BaseUri, UriKind.Absolute, out var baseUri) || baseUri.Scheme != Uri.UriSchemeHttps
            || !(baseUri.Host.EndsWith(".docusign.net", StringComparison.OrdinalIgnoreCase) || baseUri.Host.EndsWith(".docusign.com", StringComparison.OrdinalIgnoreCase)))
            throw new DocumentSigningException("DocuSign returned an unexpected API address for the account.");

        var lifetime = token.ExpiresIn > 0 ? TimeSpan.FromSeconds(token.ExpiresIn) : TokenLifetime;
        return new DocuSignSession(token.AccessToken, new Uri(baseUri, $"/restapi/v2.1/accounts/{Uri.EscapeDataString(account.AccountId)}/"), now + lifetime);
    }

    private static string CreateAssertion(DocuSignOptions options, DateTimeOffset now)
    {
        static string Encode(object part) => Base64Url.EncodeToString(JsonSerializer.SerializeToUtf8Bytes(part));
        var unsigned = Encode(new { alg = "RS256", typ = "JWT" }) + "." + Encode(new
        {
            iss = options.IntegrationKey.Trim(),
            sub = options.UserId.Trim(),
            aud = options.AuthHost,
            iat = now.ToUnixTimeSeconds(),
            exp = (now + TokenLifetime).ToUnixTimeSeconds(),
            scope = "signature impersonation",
        });

        RSA rsa;
        try { rsa = DocuSignOptions.LoadPrivateKey(options.PrivateKey); }
        // The original error is dropped on purpose: nothing about the key may reach a log.
        catch (Exception ex) when (ex is ArgumentException or CryptographicException)
        {
            throw new DocumentSigningException("The DocuSign private key could not be read. It must be the whole RSA private key in PEM format, including the BEGIN and END lines.");
        }
        using (rsa)
            return unsigned + "." + Base64Url.EncodeToString(rsa.SignData(Encoding.ASCII.GetBytes(unsigned), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1));
    }

    private static async Task<string> DescribeSignInFailureAsync(HttpResponseMessage response, CancellationToken ct)
    {
        string? error = null;
        try { error = (await response.Content.ReadFromJsonAsync<ErrorItem>(ct))?.Error; }
        catch (Exception ex) when (ex is JsonException or NotSupportedException) { }
        return error switch
        {
            "consent_required" => "DocuSign needs the user's consent before the app can sign in. Grant it once (see DocuSign in docs/setup.md), then try again.",
            "invalid_grant" => "DocuSign rejected the sign-in. Check that the integration key, user ID and private key belong together, and that the environment (Demo or Production) is right.",
            { Length: > 0 } => $"DocuSign rejected the sign-in: {error}.",
            _ => $"DocuSign rejected the sign-in ({(int)response.StatusCode}).",
        };
    }

    private static async Task<HttpResponseMessage> SendAsync(HttpClient http, HttpRequestMessage request, CancellationToken ct)
    {
        try { return await http.SendAsync(request, ct); }
        catch (HttpRequestException ex) { throw new DocumentSigningException("Unable to reach DocuSign.", ex); }
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response, CancellationToken ct)
    {
        try { return await response.Content.ReadFromJsonAsync<T>(ct) ?? throw new DocumentSigningException("DocuSign returned an empty response."); }
        catch (Exception ex) when (ex is JsonException or NotSupportedException) { throw new DocumentSigningException("DocuSign returned a response that could not be read.", ex); }
    }

    private sealed record TokenItem([property: JsonPropertyName("access_token")] string? AccessToken, [property: JsonPropertyName("expires_in")] int ExpiresIn);
    private sealed record UserInfoItem([property: JsonPropertyName("accounts")] List<AccountItem>? Accounts);
    private sealed record AccountItem([property: JsonPropertyName("account_id")] string AccountId, [property: JsonPropertyName("is_default")] bool IsDefault,
        [property: JsonPropertyName("base_uri")] string? BaseUri);
    private sealed record ErrorItem([property: JsonPropertyName("error")] string? Error);
}
