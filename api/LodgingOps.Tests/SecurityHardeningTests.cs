using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Threading.RateLimiting;
using LodgingOps.Api.Auth;
using LodgingOps.Api.Controllers;
using LodgingOps.Api.Services;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class SecretProtectorTests
{
    private static DataProtectionSecretProtector NewProtector(IDataProtectionProvider? provider = null) =>
        new(provider ?? new EphemeralDataProtectionProvider(), NullLogger<DataProtectionSecretProtector>.Instance);

    [Fact]
    public void A_protected_value_is_prefixed_hides_the_secret_and_round_trips()
    {
        var protector = NewProtector();

        var stored = protector.Protect("s3cret-password");

        Assert.StartsWith(SecretValue.Prefix, stored);
        Assert.DoesNotContain("s3cret-password", stored);
        Assert.Equal("s3cret-password", protector.Unprotect(stored));
    }

    [Fact]
    public void Protecting_twice_does_not_double_encrypt_and_empty_stays_empty()
    {
        var protector = NewProtector();
        var once = protector.Protect("abc");

        Assert.Equal(once, protector.Protect(once));
        Assert.Equal(string.Empty, protector.Protect(string.Empty));
        Assert.Equal(string.Empty, protector.Unprotect(string.Empty));
    }

    [Fact]
    public void A_legacy_plain_text_value_is_returned_as_is()
    {
        Assert.Equal("old-plain-password", NewProtector().Unprotect("old-plain-password"));
    }

    [Fact]
    public void A_value_that_cannot_be_decrypted_reads_as_not_set()
    {
        var stored = NewProtector().Protect("abc");

        // A different key ring (for example the original one was lost) cannot read it.
        Assert.Equal(string.Empty, NewProtector().Unprotect(stored));
    }
}

public class RateLimitingTests
{
    private static HttpContext Context(string? user, string ip = "10.0.0.1")
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = System.Net.IPAddress.Parse(ip);
        if (user is not null)
            context.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("preferred_username", user)], "test"));
        return context;
    }

    [Fact]
    public void Requests_count_against_the_signed_in_user_otherwise_the_address()
    {
        Assert.Equal("user:a@x.org", RateLimiting.KeyFor(Context("A@X.org")));
        Assert.Equal(RateLimiting.KeyFor(Context("a@x.org", "10.0.0.1")), RateLimiting.KeyFor(Context("A@x.org", "10.0.0.2")));
        Assert.Equal("ip:10.0.0.1", RateLimiting.KeyFor(Context(null)));
    }

    [Fact]
    public void The_global_limiter_rejects_requests_over_the_configured_limit_per_user()
    {
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["RateLimiting:RequestsPerMinute"] = "2" }).Build();
        var services = new ServiceCollection().AddLodgingOpsRateLimiting(config).BuildServiceProvider();
        var limiter = services.GetRequiredService<IOptions<RateLimiterOptions>>().Value.GlobalLimiter!;

        using var first = limiter.AttemptAcquire(Context("a@x.org"));
        using var second = limiter.AttemptAcquire(Context("a@x.org"));
        using var third = limiter.AttemptAcquire(Context("a@x.org"));
        using var otherUser = limiter.AttemptAcquire(Context("b@x.org"));

        Assert.True(first.IsAcquired);
        Assert.True(second.IsAcquired);
        Assert.False(third.IsAcquired);
        Assert.True(otherUser.IsAcquired); // one user's burst does not use up another's allowance
    }
}

public class DrInputLimitsTests
{
    private static bool IsValid(object model) => Validator.TryValidateObject(model, new ValidationContext(model), [], validateAllProperties: true);

    private static SubmitDrRequestDto Submission(int rooms = 1, int days = 3, string? notes = "ok", string actionType = "New Request") =>
        new(1, true, actionType, null, null, new DateOnly(2026, 11, 19), rooms, false, days, notes, new DrRequestIntakeDto(
            "A", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null));

    [Fact]
    public void A_normal_submission_is_valid() => Assert.True(IsValid(Submission()));

    [Theory]
    [InlineData(101, 3)]
    [InlineData(-1, 3)]
    [InlineData(1, 366)]
    [InlineData(1, -1)]
    public void Room_and_stay_counts_outside_the_allowed_range_are_rejected(int rooms, int days) =>
        Assert.False(IsValid(Submission(rooms, days)));

    [Fact]
    public void Oversized_text_is_rejected_before_it_reaches_the_database()
    {
        Assert.False(IsValid(Submission(notes: new string('x', DrInputLimits.NotesText + 1))));
        Assert.False(IsValid(Submission(actionType: new string('x', DrInputLimits.ShortText + 1))));
        Assert.False(IsValid(new DrNewClientDto(new string('x', DrInputLimits.ShortText + 1), "L", null, 1, 0, null, 0)));
        Assert.False(IsValid(new DrNewClientDto("F", "L", null, DrInputLimits.MaxPeople + 1, 0, null, 0)));
        Assert.False(IsValid(new DrRequestIntakeDto(new string('x', DrInputLimits.ShortText + 1), null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null)));
    }
}

public class BootstrapAdminConfigurationTests
{
    [Fact]
    public async Task A_configured_bootstrap_admin_replaces_the_built_in_address()
    {
        await using var db = TestDbContextFactory.Create();

        Assert.True(await BootstrapAdmin.EnsureAsync(db, " First.Admin@contoso.org "));

        var admin = db.AppUsers.Single();
        Assert.Equal("first.admin@contoso.org", admin.Email);
        Assert.Equal(AppRole.Admin, admin.Role);
    }

    [Fact]
    public async Task A_blank_configured_address_falls_back_to_the_built_in_one()
    {
        await using var db = TestDbContextFactory.Create();

        Assert.True(await BootstrapAdmin.EnsureAsync(db, "  "));

        Assert.Equal(BootstrapAdmin.Email, db.AppUsers.Single().Email);
    }
}
