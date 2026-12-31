using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using LodgingOps.Domain.Secrets;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace LodgingOps.Api.Auth;

/// <summary>
/// Lets another application's server (the Disaster Inventory Management System) call the endpoints under <c>api/integrations</c> with
/// a shared key in the <c>X-Api-Key</c> header. The key comes from <see cref="AppSecrets.LodgingApiKey"/>; until it is set, nobody gets in.
/// Only <see cref="Policies.Integration"/> uses this scheme and the caller has no app role, so the key opens nothing else.
/// </summary>
public sealed class IntegrationKeyAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory loggerFactory, UrlEncoder encoder, IConfiguration configuration)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, loggerFactory, encoder)
{
    public const string SchemeName = "IntegrationKey";
    public const string HeaderName = "X-Api-Key";

    /// <summary>A shorter key is treated as not set, so a guessable one never opens the endpoints.</summary>
    public const int MinimumKeyLength = 32;

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var sent = Request.Headers[HeaderName].ToString();
        if (sent.Length == 0) return Task.FromResult(AuthenticateResult.NoResult());
        if (!Matches(sent, AppSecrets.Usable(configuration[AppSecrets.LodgingApiKey])))
            return Task.FromResult(AuthenticateResult.Fail("The integration key is not valid."));

        var identity = new ClaimsIdentity([new Claim("name", "Disaster Inventory Management System")], SchemeName);
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
    }

    /// <summary>Compares hashes in constant time, so the answer's timing says nothing about the key.</summary>
    public static bool Matches(string sent, string expected) =>
        expected.Length >= MinimumKeyLength
        && CryptographicOperations.FixedTimeEquals(SHA256.HashData(Encoding.UTF8.GetBytes(sent)), SHA256.HashData(Encoding.UTF8.GetBytes(expected)));
}
