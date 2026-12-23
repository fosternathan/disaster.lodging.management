using System.Net;
using System.Net.Http.Json;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace LodgingOps.Tests;

/// <summary>
/// Starts the real API in-process (real authentication, authorization, filters and security log) over an in-memory database and
/// signs in with real session tokens, so the permission rules are proven on the actual request pipeline.
/// </summary>
public sealed class ApiPipelineTests : IClassFixture<ApiPipelineTests.ApiFactory>
{
    public sealed class ApiFactory : WebApplicationFactory<Program>
    {
        private readonly string _database = "pipeline-" + Guid.NewGuid().ToString("N");

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureServices(services =>
            {
                foreach (var d in services.Where(d =>
                             d.ServiceType == typeof(ApplicationDbContext)
                             || d.ServiceType == typeof(DbContextOptions<ApplicationDbContext>)
                             || d.ServiceType == typeof(DbContextOptions)
                             || (d.ServiceType.IsGenericType && d.ServiceType.GenericTypeArguments.Contains(typeof(ApplicationDbContext)))).ToList())
                    services.Remove(d);
                services.AddDbContext<ApplicationDbContext>(o => o.UseInMemoryDatabase(_database));
            });
        }
    }

    private readonly ApiFactory _factory;

    public ApiPipelineTests(ApiFactory factory)
    {
        _factory = factory;
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        if (db.UserSessions.Any()) return;
        foreach (var role in new[] { AppRole.Admin, AppRole.FullAccess, AppRole.Viewer })
        {
            var user = new AppUser { Email = $"pipeline-{role}@example.org".ToLowerInvariant(), DisplayName = role.ToString(), Role = role, SignInMethod = SignInMethod.Email };
            db.AppUsers.Add(user);
            db.UserSessions.Add(new UserSession
            {
                AppUser = user,
                TokenHash = EmailSignInService.HashToken(Token(role)),
                CreatedAtUtc = DateTime.UtcNow,
                ExpiresAtUtc = DateTime.UtcNow.AddHours(1),
            });
        }
        db.SaveChanges();
    }

    private static string Token(AppRole role) => EmailSignInService.TokenPrefix + "pipeline-test-" + role;

    private HttpClient As(AppRole? role, AppRole? actingAs = null)
    {
        var client = _factory.CreateClient();
        if (role is { } r) client.DefaultRequestHeaders.Authorization = new("Bearer", Token(r));
        if (actingAs is { } a) client.DefaultRequestHeaders.Add("X-Role-Override", a.ToString());
        return client;
    }

    private static readonly object EmptyBody = new { };

    [Fact]
    public async Task Someone_who_is_not_signed_in_gets_401()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await As(null).PostAsJsonAsync("/api/clients", EmptyBody)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await As(null).GetAsync("/api/clients")).StatusCode);
    }

    [Fact]
    public async Task A_viewer_can_read_but_is_refused_a_write_before_the_body_is_even_validated()
    {
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.Viewer).GetAsync("/api/clients")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Viewer).PostAsJsonAsync("/api/clients", EmptyBody)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Viewer).DeleteAsync("/api/hotels/1")).StatusCode);
    }

    [Fact]
    public async Task Full_access_may_edit_but_not_administer()
    {
        var write = await As(AppRole.FullAccess).DeleteAsync("/api/hotels/999");
        Assert.Equal(HttpStatusCode.NotFound, write.StatusCode); // allowed through to the action, which finds nothing

        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.FullAccess).GetAsync("/api/settings")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.FullAccess).GetAsync("/api/deleted-items")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.FullAccess).PostAsJsonAsync("/api/reports", EmptyBody)).StatusCode);
    }

    [Fact]
    public async Task An_admin_passes_the_admin_policy()
    {
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.Admin).GetAsync("/api/settings")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.Admin).GetAsync("/api/deleted-items")).StatusCode);
    }

    [Fact]
    public async Task An_admin_acting_as_a_viewer_is_held_to_that_role()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Admin, AppRole.Viewer).PostAsJsonAsync("/api/clients", EmptyBody)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Admin, AppRole.FullAccess).GetAsync("/api/settings")).StatusCode);
    }

    [Fact]
    public async Task A_refused_request_is_written_to_the_security_log()
    {
        await As(AppRole.Viewer).PostAsJsonAsync("/api/clients", EmptyBody);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.Contains(db.SecurityLog.AsNoTracking().ToList(),
            e => e.EventType == SecurityEvents.AccessDenied && e.Detail!.Contains("POST /api/clients (403)"));
    }

    [Fact]
    public async Task A_dr_user_is_refused_the_staff_screens()
    {
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Admin, AppRole.DrUser).GetAsync("/api/clients")).StatusCode);
    }

    [Fact]
    public async Task A_list_that_has_not_changed_answers_304_to_its_own_etag_and_a_change_answers_200()
    {
        var first = await As(AppRole.Viewer).GetAsync("/api/hotels");
        var etag = first.Headers.ETag!.Tag;

        var again = As(AppRole.Viewer);
        again.DefaultRequestHeaders.IfNoneMatch.ParseAdd(etag);
        Assert.Equal(HttpStatusCode.NotModified, (await again.GetAsync("/api/hotels")).StatusCode);

        var stale = As(AppRole.Viewer);
        stale.DefaultRequestHeaders.IfNoneMatch.ParseAdd("\"something-else\"");
        Assert.Equal(HttpStatusCode.OK, (await stale.GetAsync("/api/hotels")).StatusCode);
    }

    [Fact]
    public async Task The_home_figures_are_open_to_staff_and_closed_to_dr_users()
    {
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.Viewer).GetAsync("/api/home/figures")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Admin, AppRole.DrUser).GetAsync("/api/home/figures")).StatusCode);
    }

    [Fact]
    public async Task The_contract_services_resolve_from_the_container_and_a_viewer_can_list_contracts()
    {
        Assert.Equal(HttpStatusCode.OK, (await As(AppRole.Viewer).GetAsync("/api/contracts")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await As(AppRole.Viewer).GetAsync("/api/contracts/999999/reservation-report")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await As(AppRole.Viewer).PostAsJsonAsync("/api/contracts/1/amendments", EmptyBody)).StatusCode);
    }
}
