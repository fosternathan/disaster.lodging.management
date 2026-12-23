using Azure.Core;
using Azure.Identity;
using LodgingOps.Application.Abstractions;

namespace LodgingOps.Infrastructure.Services;

/// <summary>
/// Gets an Exchange Online access token for the API's Azure identity (its managed identity in Azure, the developer's
/// sign-in locally). The identity needs the IMAP.AccessAsApp role and full access to the mailbox; see infra/README.md.
/// </summary>
public sealed class AzureIdentityMailboxTokenProvider : IMailboxTokenProvider
{
    public const string ExchangeScope = "https://outlook.office365.com/.default";

    private readonly TokenCredential _credential;

    public AzureIdentityMailboxTokenProvider() : this(new DefaultAzureCredential()) { }

    public AzureIdentityMailboxTokenProvider(TokenCredential credential) => _credential = credential;

    public async Task<string> GetAccessTokenAsync(CancellationToken ct) =>
        (await _credential.GetTokenAsync(new TokenRequestContext([ExchangeScope]), ct)).Token;
}
