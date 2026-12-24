using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class WelcomeMessageTests
{
    [Theory]
    [InlineData(AppRole.Admin, AppSettingKeys.WelcomeMessage)]
    [InlineData(AppRole.FullAccess, AppSettingKeys.WelcomeMessage)]
    [InlineData(AppRole.Viewer, AppSettingKeys.WelcomeMessage)]
    [InlineData(AppRole.DrUser, AppSettingKeys.DrWelcomeMessage)]
    public async Task Each_role_gets_its_own_message(AppRole role, string key)
    {
        await using var db = TestDbContextFactory.Create();
        await AppSettingsSeeder.EnsureKnownAsync(db);

        var result = ValueOf(await new WelcomeMessageController(db, new TestCurrentUser(role)).Get(default));

        Assert.Equal(AppSettingKeys.InitialValues[key], result.Message);
    }

    [Fact]
    public async Task A_missing_row_gives_an_empty_message()
    {
        await using var db = TestDbContextFactory.Create();

        var result = ValueOf(await new WelcomeMessageController(db, new TestCurrentUser(AppRole.Viewer)).Get(default));

        Assert.Equal(string.Empty, result.Message);
    }

    [Fact]
    public async Task A_cleared_message_stays_cleared_after_the_seeder_runs_again()
    {
        await using var db = TestDbContextFactory.Create();
        await AppSettingsSeeder.EnsureKnownAsync(db);
        var settings = new SettingsController(db, new TestCurrentUser(AppRole.Admin));
        var row = ValueOf(await settings.GetAll(default)).Single(s => s.Key == AppSettingKeys.WelcomeMessage);

        await settings.Update(row.Id, new UpdateAppSettingDto(""), default);
        await AppSettingsSeeder.EnsureKnownAsync(db);

        var result = ValueOf(await new WelcomeMessageController(db, new TestCurrentUser(AppRole.Viewer)).Get(default));
        Assert.Equal(string.Empty, result.Message);
    }

    [Fact]
    public async Task A_message_over_the_length_limit_is_400()
    {
        await using var db = TestDbContextFactory.Create();
        await AppSettingsSeeder.EnsureKnownAsync(db);
        var settings = new SettingsController(db, new TestCurrentUser(AppRole.Admin));
        var row = ValueOf(await settings.GetAll(default)).Single(s => s.Key == AppSettingKeys.DrWelcomeMessage);

        var result = await settings.Update(row.Id, new UpdateAppSettingDto(new string('a', AppSettingKeys.WelcomeMessageMaxLength + 1)), default);

        Assert.Equal(400, StatusOf(result));
    }
}
