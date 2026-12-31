using System.Net;
using System.Net.Http.Json;
using LodgingOps.Api.Auth;
using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Domain.Secrets;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;

namespace LodgingOps.Tests;

public sealed class IntegrationsTests(ApiPipelineTests.ApiFactory factory) : IClassFixture<ApiPipelineTests.ApiFactory>
{
    private const string Key = "integration-test-key-0123456789abcdef";

    private HttpClient Client(string? configured, string? sent)
    {
        var client = factory.WithWebHostBuilder(b => b.UseSetting(AppSecrets.LodgingApiKey, configured ?? "")).CreateClient();
        if (sent is not null) client.DefaultRequestHeaders.Add(IntegrationKeyAuthenticationHandler.HeaderName, sent);
        return client;
    }

    [Theory]
    [InlineData(Key, Key, HttpStatusCode.NoContent)]
    [InlineData(Key, null, HttpStatusCode.Unauthorized)]
    [InlineData(Key, "wrong", HttpStatusCode.Unauthorized)]
    [InlineData(null, Key, HttpStatusCode.Unauthorized)]                          // not set up
    [InlineData("CHANGE-ME", "CHANGE-ME", HttpStatusCode.Unauthorized)]           // still the placeholder
    [InlineData("short", "short", HttpStatusCode.Unauthorized)]                   // too short to be safe
    public async Task Only_the_configured_key_gets_in(string? configured, string? sent, HttpStatusCode expected) =>
        Assert.Equal(expected, (await Client(configured, sent).GetAsync("/api/integrations/status")).StatusCode);

    [Fact]
    public async Task The_key_opens_nothing_else_and_a_signed_in_user_cannot_call_the_integration()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await Client(Key, Key).GetAsync("/api/hotels")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Client(Key, Key).GetAsync("/api/clients")).StatusCode);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var user = new AppUser { Email = "integration-admin@example.org", DisplayName = "Admin", Role = AppRole.Admin, SignInMethod = SignInMethod.Email };
            db.AppUsers.Add(user);
            db.UserSessions.Add(new UserSession
            {
                AppUser = user,
                TokenHash = EmailSignInService.HashToken(EmailSignInService.TokenPrefix + "integration-admin"),
                CreatedAtUtc = DateTime.UtcNow,
                ExpiresAtUtc = DateTime.UtcNow.AddHours(1),
            });
            db.SaveChanges();
        }
        var admin = factory.CreateClient();
        admin.DefaultRequestHeaders.Authorization = new("Bearer", EmailSignInService.TokenPrefix + "integration-admin");
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/hotels")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await admin.GetAsync("/api/integrations/hotels?drNumber=466-22")).StatusCode);
    }

    [Fact]
    public async Task Only_the_hotels_in_use_on_that_DR_are_listed()
    {
        var db = TestDbContextFactory.Create();
        var dr = new DisasterResponse { Name = "Tornado", DrNumber = 466, FiscalYear = 2022 };
        var other = new DisasterResponse { Name = "Wildfire", DrNumber = 466, FiscalYear = 2023 };
        Hotel H(string name, bool hidden = false) => new() { Name = name, City = "Mayfield", StateCode = "KY", ContactPhone = "555-0111", IsHidden = hidden };
        Contract C(DisasterResponse d, Hotel h, int id, ContractStatus status = ContractStatus.Executed, bool hidden = false) =>
            new() { DisasterResponse = d, Hotel = h, ContractId = id, Status = status, IsHidden = hidden };
        LodgingRequest R(Hotel h, string id, string status) => new() { DisasterResponse = dr, Hotel = h, RequestId = id, Status = status };
        db.Contracts.AddRange(C(dr, H("Contracted"), 1), C(dr, H("Voided"), 2, ContractStatus.Voided), C(dr, H("Deleted contract"), 3, hidden: true),
            C(dr, H("Deleted hotel", hidden: true), 4), C(other, H("Other DR"), 5));
        db.LodgingRequests.AddRange(R(H("Requested"), "a", LodgingRequestStatus.New), R(H("Cancelled"), "b", LodgingRequestStatus.Cancelled));
        db.Hotels.Add(H("Unused"));
        await db.SaveChangesAsync();

        var found = (await new IntegrationsController(db).Hotels(" 466-22 ", default)).Value!;
        Assert.True(found.DrFound);
        Assert.Equal(["Contracted", "Requested"], found.Hotels.Select(h => h.Name));
        Assert.Equal(("Mayfield", "KY", "555-0111"), (found.Hotels[0].City, found.Hotels[0].StateCode, found.Hotels[0].Phone));

        var unknown = (await new IntegrationsController(db).Hotels("999-22", default)).Value!;
        Assert.False(unknown.DrFound);
        Assert.Empty(unknown.Hotels);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("466")]
    [InlineData("466-2022")]
    [InlineData("-1-22")]
    [InlineData("abc-22")]
    public async Task A_DR_number_that_is_not_one_is_refused(string? number) =>
        Assert.IsType<BadRequestObjectResult>((await new IntegrationsController(TestDbContextFactory.Create()).Hotels(number, default)).Result);
}
