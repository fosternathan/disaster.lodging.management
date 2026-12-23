using LodgingOps.Application.Abstractions;
using MailKit;
using MailKit.Net.Imap;
using MailKit.Search;
using MailKit.Security;
using Microsoft.Extensions.Logging;

namespace LodgingOps.Infrastructure.Services;

/// <summary>Reads unread mail from the INBOX over IMAP. Port 993 uses implicit TLS; anything else negotiates STARTTLS.</summary>
public sealed class ImapMailboxReader : IMailboxReader
{
    private readonly ILogger<ImapMailboxReader> _logger;
    private readonly IMailboxTokenProvider _tokens;

    /// <summary>Gives up on a connect, login or fetch that stalls, so one unreachable mail server cannot hang the polling loop.</summary>
    private const int ClientTimeoutMs = 60_000;

    public ImapMailboxReader(ILogger<ImapMailboxReader> logger, IMailboxTokenProvider tokens)
    {
        _logger = logger;
        _tokens = tokens;
    }

    /// <summary>
    /// Port 993 uses implicit TLS and every other port must offer STARTTLS. The one exception is a server on this same
    /// machine (localhost or a loopback address), which is read unencrypted so a local test mail server works; credentials
    /// never cross a network in clear text.
    /// </summary>
    public static SecureSocketOptions SecurityFor(string host, int port)
    {
        if (port == MailboxImportSettings.DefaultPort) return SecureSocketOptions.SslOnConnect;
        return IsLoopback(host) ? SecureSocketOptions.None : SecureSocketOptions.StartTls;
    }

    private static bool IsLoopback(string host) =>
        host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
        || (System.Net.IPAddress.TryParse(host, out var address) && System.Net.IPAddress.IsLoopback(address));

    public async Task<int> PollAsync(MailboxImportSettings settings, Func<InboundEmail, CancellationToken, Task<bool>> handler, CancellationToken ct)
    {
        using var client = new ImapClient { Timeout = ClientTimeoutMs };
        var security = SecurityFor(settings.Host, settings.Port);
        await client.ConnectAsync(settings.Host, settings.Port, security, ct);
        if (settings.UseOAuth)
        {
            // Exchange Online no longer accepts IMAP passwords: sign in with an access token for the API's Azure identity.
            var token = await _tokens.GetAccessTokenAsync(ct);
            await client.AuthenticateAsync(new SaslMechanismOAuth2(settings.Username, token), ct);
        }
        else
        {
            await client.AuthenticateAsync(settings.Username, settings.Password, ct);
        }

        var inbox = client.Inbox;
        await inbox.OpenAsync(FolderAccess.ReadWrite, ct);
        var unread = await inbox.SearchAsync(SearchQuery.NotSeen, ct);

        var handled = 0;
        foreach (var uid in unread)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                // MailKit fetches with BODY.PEEK, so reading doesn't mark the message seen; we do that only on success.
                var message = await inbox.GetMessageAsync(uid, ct);
                var email = new InboundEmail(
                    message.MessageId ?? $"uid-{uid.Id}",
                    message.Subject ?? string.Empty,
                    message.From.Mailboxes.FirstOrDefault()?.Address ?? string.Empty,
                    message.HtmlBody,
                    message.TextBody,
                    message.Date);

                if (await handler(email, ct))
                {
                    await inbox.AddFlagsAsync(uid, MessageFlags.Seen, true, ct);
                    handled++;
                }
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception ex)
            {
                // One bad message must not block the rest; it stays unread and is retried next poll.
                _logger.LogError(ex, "Failed to import mailbox message {Uid}; it was left unread.", uid.Id);
            }
        }

        await client.DisconnectAsync(true, ct);
        return handled;
    }
}
