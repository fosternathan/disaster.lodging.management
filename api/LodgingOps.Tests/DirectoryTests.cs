using System.Security.Claims;
using LodgingOps.Api.Auth;
using LodgingOps.Api.Controllers;
using LodgingOps.Api.Services;
using LodgingOps.Application.Abstractions;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;

namespace LodgingOps.Tests;

public class DirectoryTests
{
    private sealed class FakeDirectory(params DirectoryUser[] users) : IDirectoryService
    {
        public IReadOnlyList<string>? GroupIds;
        public Task<IReadOnlyList<DirectoryUser>> GetUsersAsync(IReadOnlyList<string> groupIds, CancellationToken ct = default)
        {
            GroupIds = groupIds;
            return Task.FromResult<IReadOnlyList<DirectoryUser>>(users);
        }
    }

    [Fact]
    public void Graph_pages_are_merged_deduped_and_sorted_and_skip_users_without_email()
    {
        var page1 = """{"value":[{"displayName":"Zed Z","mail":"zed@x.org"},{"displayName":"No Mail","mail":null,"userPrincipalName":null},{"displayName":"Amy A","mail":null,"userPrincipalName":"amy@x.org"}]}""";
        var page2 = """{"value":[{"displayName":"Gone","mail":"gone@x.org","accountEnabled":false},{"displayName":"Zed Again","mail":"ZED@x.org"},{"displayName":"","mail":"bob@x.org"}]}""";

        var result = GraphDirectoryService.Parse([page1, page2]);

        Assert.Equal(["amy@x.org", "bob@x.org", "zed@x.org"], result.Select(u => u.Email));
        Assert.Equal("bob@x.org", result[1].DisplayName); // falls back to the email when there is no name
    }

    [Theory]
    [InlineData(null, 0)]
    [InlineData("  ", 0)]
    [InlineData("a;b, c\nd", 4)]
    public void Group_ids_are_split_on_common_separators(string? value, int expected) =>
        Assert.Equal(expected, DirectoryController.SplitGroupIds(value).Length);

    [Fact]
    public async Task Requestors_passes_the_configured_groups_to_the_directory()
    {
        await using var db = TestDbContextFactory.Create();
        db.AppSettings.Add(new AppSetting { Key = AppSettingKeys.RequestorGroups, Value = "g1; g2" });
        await db.SaveChangesAsync();
        var fake = new FakeDirectory(new DirectoryUser("Amy", "amy@x.org"));

        var result = await Controller(db, fake).Requestors();

        Assert.Equal(["g1", "g2"], fake.GroupIds);
        Assert.Single(Assert.IsAssignableFrom<IReadOnlyList<DirectoryUser>>(Assert.IsType<OkObjectResult>(result.Result).Value));
    }

    [Fact]
    public async Task Requestors_lists_everyone_when_no_group_is_configured()
    {
        await using var db = TestDbContextFactory.Create();
        var fake = new FakeDirectory();

        await Controller(db, fake).Requestors();

        Assert.Empty(fake.GroupIds!);
    }

    [Theory]
    [InlineData(AppRole.Viewer, "Bearer")]
    [InlineData(AppRole.DrUser, "Bearer")]
    [InlineData(AppRole.Admin, SessionAuthenticationHandler.SchemeName)] // email sign-in
    public async Task Requestors_is_refused_to_non_editors_and_email_sign_ins(AppRole role, string scheme)
    {
        await using var db = TestDbContextFactory.Create();
        var fake = new FakeDirectory();

        var result = await Controller(db, fake, role, scheme).Requestors();

        Assert.Equal(403, Assert.IsType<StatusCodeResult>(result.Result).StatusCode);
        Assert.Null(fake.GroupIds);
    }

    private static DirectoryController Controller(ApplicationDbContext db, IDirectoryService directory, AppRole role = AppRole.FullAccess, string scheme = "Bearer") =>
        new(db, directory, new TestCurrentUser(role), NullLogger<DirectoryController>.Instance)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([], scheme)) },
            },
        };
}
