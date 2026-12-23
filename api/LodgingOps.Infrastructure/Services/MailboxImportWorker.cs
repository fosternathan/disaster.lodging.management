using LodgingOps.Application.Abstractions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace LodgingOps.Infrastructure.Services;

/// <summary>Background loop that polls the import mailbox. The interval and on/off switch come from Settings and are re-read every cycle.</summary>
public sealed class MailboxImportWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<MailboxImportWorker> _logger;

    public MailboxImportWorker(IServiceScopeFactory scopes, ILogger<MailboxImportWorker> logger)
    {
        _scopes = scopes;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var delay = TimeSpan.FromMinutes(MailboxImportSettings.DefaultPollMinutes);
            try
            {
                using var scope = _scopes.CreateScope();
                delay = await scope.ServiceProvider.GetRequiredService<MailboxImportRunner>().RunOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                // Bad credentials, an unreachable server, or a database not ready yet: log and try again next cycle.
                _logger.LogError(ex, "Mailbox import cycle failed.");
            }

            try
            {
                await Task.Delay(delay, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }
}
