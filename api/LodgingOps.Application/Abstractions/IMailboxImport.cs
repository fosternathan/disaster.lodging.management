namespace LodgingOps.Application.Abstractions;

/// <summary>An email read from the import mailbox.</summary>
public sealed record InboundEmail(string MessageId, string Subject, string FromAddress, string? HtmlBody, string? TextBody, DateTimeOffset ReceivedUtc);

/// <summary>The mailbox import settings, with defaults applied. <see cref="IsConfigured"/> is false until host and credentials are set.</summary>
/// <param name="UseOAuth">
/// True to sign in with an OAuth2 access token for the API's Azure identity (Exchange Online app-only IMAP) instead of
/// <paramref name="Password"/>.
/// </param>
public sealed record MailboxImportSettings(bool Enabled, string Address, string Host, int Port, string Username, string Password, int PollMinutes, bool UseOAuth = false)
{
    public const int DefaultPort = 993;
    public const int DefaultPollMinutes = 5;

    public bool IsConfigured => Host.Length > 0 && Username.Length > 0;
}

public interface IMailboxImportSettings
{
    Task<MailboxImportSettings> GetAsync(CancellationToken ct);
}

/// <summary>Gets the OAuth2 access token the API uses to sign in to the import mailbox.</summary>
public interface IMailboxTokenProvider
{
    Task<string> GetAccessTokenAsync(CancellationToken ct);
}

/// <summary>Reads unread mail from the import mailbox.</summary>
public interface IMailboxReader
{
    /// <summary>
    /// Passes each unread email to <paramref name="handler"/>. An email is marked read only when the handler returns true;
    /// one that returns false or throws stays unread and is offered again on the next poll. Returns the number handled.
    /// </summary>
    Task<int> PollAsync(MailboxImportSettings settings, Func<InboundEmail, CancellationToken, Task<bool>> handler, CancellationToken ct);
}

/// <summary>Turns an inbound email into lodging request changes.</summary>
public interface IInboundEmailHandler
{
    /// <summary>True when the email was processed (or deliberately ignored) and should be marked read.</summary>
    Task<bool> HandleAsync(InboundEmail email, CancellationToken ct);
}
