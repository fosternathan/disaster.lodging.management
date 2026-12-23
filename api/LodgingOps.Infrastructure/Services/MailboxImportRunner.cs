using LodgingOps.Application.Abstractions;
using Microsoft.Extensions.Logging;

namespace LodgingOps.Infrastructure.Services;

/// <summary>One polling cycle: reads the settings and, when import is enabled and configured, polls the mailbox.</summary>
public sealed class MailboxImportRunner
{
    private readonly IMailboxImportSettings _settings;
    private readonly IMailboxReader _reader;
    private readonly IInboundEmailHandler _handler;
    private readonly ILogger<MailboxImportRunner> _logger;

    public MailboxImportRunner(IMailboxImportSettings settings, IMailboxReader reader, IInboundEmailHandler handler, ILogger<MailboxImportRunner> logger)
    {
        _settings = settings;
        _reader = reader;
        _handler = handler;
        _logger = logger;
    }

    /// <summary>Runs one cycle and returns how long to wait before the next one (the configured interval).</summary>
    public async Task<TimeSpan> RunOnceAsync(CancellationToken ct)
    {
        var settings = await _settings.GetAsync(ct);
        var interval = TimeSpan.FromMinutes(settings.PollMinutes);

        if (!settings.Enabled) return interval;
        if (!settings.IsConfigured)
        {
            _logger.LogWarning("Mailbox import is enabled but the IMAP host or username has not been set.");
            return interval;
        }

        var handled = await _reader.PollAsync(settings, _handler.HandleAsync, ct);
        if (handled > 0) _logger.LogInformation("Mailbox import processed {Count} email(s) from {Address}.", handled, settings.Address);
        return interval;
    }
}
