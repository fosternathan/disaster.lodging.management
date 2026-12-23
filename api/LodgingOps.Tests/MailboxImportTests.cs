using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Secrets;
using LodgingOps.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace LodgingOps.Tests;

public class MailboxImportTests
{
    [Fact]
    public async Task Settings_default_to_disabled_port_993_and_five_minutes()
    {
        var settings = await TestMailbox.Reader().GetAsync(default);

        Assert.False(settings.Enabled);
        Assert.Equal(993, settings.Port);
        Assert.Equal(5, settings.PollMinutes);
        Assert.False(settings.IsConfigured);
    }

    [Fact]
    public async Task Enabled_and_poll_interval_are_read_from_the_settings_table_and_the_rest_from_configuration()
    {
        var config = TestConfiguration.Of(
            (AppSecrets.MailboxImportAddress, " staff@example.org "),
            (AppSecrets.MailboxImportHost, "imap.example.org"),
            (AppSecrets.MailboxImportPort, "143"),
            (AppSecrets.MailboxImportPassword, "secret"));

        var settings = await TestMailbox.Reader(config,
            (AppSettingKeys.MailboxImportEnabled, " True "),
            (AppSettingKeys.MailboxImportPollMinutes, "15")).GetAsync(default);

        Assert.True(settings.Enabled);
        Assert.Equal("staff@example.org", settings.Address);
        Assert.Equal("staff@example.org", settings.Username);
        Assert.Equal("secret", settings.Password);
        Assert.Equal(143, settings.Port);
        Assert.Equal(15, settings.PollMinutes);
        Assert.True(settings.IsConfigured);
    }

    [Fact]
    public async Task The_username_is_read_from_configuration_when_set()
    {
        var config = TestConfiguration.Of((AppSecrets.MailboxImportUsername, "svc-lodging"), (AppSecrets.MailboxImportAddress, "staff@example.org"));

        var settings = await TestMailbox.Reader(config).GetAsync(default);

        Assert.Equal("svc-lodging", settings.Username);
    }

    [Theory]
    [InlineData("0")]
    [InlineData("-3")]
    [InlineData("abc")]
    public async Task An_invalid_poll_interval_or_port_falls_back_to_the_default(string raw)
    {
        var config = TestConfiguration.Of((AppSecrets.MailboxImportPort, raw));

        var settings = await TestMailbox.Reader(config, (AppSettingKeys.MailboxImportPollMinutes, raw)).GetAsync(default);

        Assert.Equal(5, settings.PollMinutes);
        Assert.Equal(993, settings.Port);
    }

    [Fact]
    public void The_mailbox_credentials_are_not_settings()
    {
        Assert.DoesNotContain(AppSettingKeys.Known, k => k.Key is "MailboxImportPassword" or "MailboxImportUsername");
    }

    [Fact]
    public async Task A_placeholder_or_missing_mailbox_password_is_read_as_not_set()
    {
        await using var db = TestDbContextFactory.Create();

        var placeholder = await TestMailbox.Reader(TestConfiguration.Of((AppSecrets.MailboxImportPassword, AppSecrets.Placeholder))).GetAsync(default);
        var missing = await TestMailbox.Reader(TestConfiguration.Of()).GetAsync(default);

        Assert.Equal(string.Empty, placeholder.Password);
        Assert.Equal(string.Empty, missing.Password);
    }

    [Fact]
    public async Task A_disabled_mailbox_is_not_polled()
    {
        var reader = new FakeReader();
        var runner = Runner(new MailboxImportSettings(false, "a@b.org", "h", 993, "u", "p", 5), reader);

        var delay = await runner.RunOnceAsync(default);

        Assert.Equal(0, reader.Polls);
        Assert.Equal(TimeSpan.FromMinutes(5), delay);
    }

    [Fact]
    public async Task An_enabled_but_unconfigured_mailbox_is_not_polled()
    {
        var reader = new FakeReader();
        var runner = Runner(new MailboxImportSettings(true, "", "", 993, "", "", 5), reader);

        await runner.RunOnceAsync(default);

        Assert.Equal(0, reader.Polls);
    }

    [Fact]
    public async Task An_enabled_mailbox_is_polled_and_the_configured_interval_is_returned()
    {
        var reader = new FakeReader();
        var runner = Runner(new MailboxImportSettings(true, "a@b.org", "h", 993, "u", "p", 12), reader);

        var delay = await runner.RunOnceAsync(default);

        Assert.Equal(1, reader.Polls);
        Assert.Equal(TimeSpan.FromMinutes(12), delay);
    }

    [Fact]
    public async Task Emails_are_passed_to_the_handler_and_only_handled_ones_count()
    {
        var reader = new FakeReader { Emails = [Email("one"), Email("two")] };
        var handler = new FakeHandler(email => email.Subject == "one");
        var runner = Runner(new MailboxImportSettings(true, "a@b.org", "h", 993, "u", "p", 5), reader, handler);

        await runner.RunOnceAsync(default);

        Assert.Equal(["one", "two"], handler.Seen);
        Assert.Equal(1, reader.HandledCount);
    }

    private static InboundEmail Email(string subject) => new($"<{subject}@x>", subject, "sender@example.org", null, "body", DateTimeOffset.UtcNow);

    private static MailboxImportRunner Runner(MailboxImportSettings settings, FakeReader reader, FakeHandler? handler = null) =>
        new(new FakeSettings(settings), reader, handler ?? new FakeHandler(_ => true), NullLogger<MailboxImportRunner>.Instance);

    private sealed class FakeSettings(MailboxImportSettings settings) : IMailboxImportSettings
    {
        public Task<MailboxImportSettings> GetAsync(CancellationToken ct) => Task.FromResult(settings);
    }

    private sealed class FakeHandler(Func<InboundEmail, bool> accept) : IInboundEmailHandler
    {
        public List<string> Seen { get; } = [];
        public Task<bool> HandleAsync(InboundEmail email, CancellationToken ct)
        {
            Seen.Add(email.Subject);
            return Task.FromResult(accept(email));
        }
    }

    private sealed class FakeReader : IMailboxReader
    {
        public List<InboundEmail> Emails { get; init; } = [];
        public int Polls { get; private set; }
        public int HandledCount { get; private set; }

        public async Task<int> PollAsync(MailboxImportSettings settings, Func<InboundEmail, CancellationToken, Task<bool>> handler, CancellationToken ct)
        {
            Polls++;
            foreach (var email in Emails)
                if (await handler(email, ct)) HandledCount++;
            return HandledCount;
        }
    }
}

public class ImapSecurityTests
{
    [Theory]
    [InlineData("outlook.office365.com", 993, MailKit.Security.SecureSocketOptions.SslOnConnect)]
    [InlineData("imap.example.org", 143, MailKit.Security.SecureSocketOptions.StartTls)]
    [InlineData("imap.example.org", 3143, MailKit.Security.SecureSocketOptions.StartTls)]
    [InlineData("localhost", 3143, MailKit.Security.SecureSocketOptions.None)]
    [InlineData("LOCALHOST", 143, MailKit.Security.SecureSocketOptions.None)]
    [InlineData("127.0.0.1", 3143, MailKit.Security.SecureSocketOptions.None)]
    [InlineData("::1", 3143, MailKit.Security.SecureSocketOptions.None)]
    [InlineData("localhost", 993, MailKit.Security.SecureSocketOptions.SslOnConnect)]
    [InlineData("10.0.0.5", 143, MailKit.Security.SecureSocketOptions.StartTls)]
    [InlineData("localhost.example.org", 143, MailKit.Security.SecureSocketOptions.StartTls)]
    public void Only_a_server_on_this_machine_is_read_without_encryption(string host, int port, MailKit.Security.SecureSocketOptions expected)
    {
        Assert.Equal(expected, LodgingOps.Infrastructure.Services.ImapMailboxReader.SecurityFor(host, port));
    }
}
