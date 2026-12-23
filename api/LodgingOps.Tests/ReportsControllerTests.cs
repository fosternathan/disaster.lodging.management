using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class ReportsControllerTests
{
    private const string Url = "https://app.powerbi.com/reportEmbed?reportId=abc&autoAuth=true&ctid=def";

    private static ReportsController As(ApplicationDbContext db, AppRole role) => new(db, new TestCurrentUser(role));

    private static UpsertReportDto Dto(string name, string embed = Url, bool home = true, bool nav = true, string? icon = null, bool adminOnly = false) => new(name, embed, icon, adminOnly, home, nav);

    [Theory]
    [InlineData(Url, Url)]
    [InlineData($"<iframe title=\"AccrualReport-Dev\" width=\"1140\" src=\"{Url}\" frameborder=\"0\" allowFullScreen=\"true\"></iframe>", Url)]
    [InlineData("<IFRAME src='https://example.com/r?a=1&amp;b=2'></IFRAME>", "https://example.com/r?a=1&b=2")]
    [InlineData("http://example.com/insecure", null)]
    [InlineData("javascript:alert(1)", null)]
    [InlineData("<iframe src=\"http://example.com\"></iframe>", null)]
    [InlineData("not a url", null)]
    [InlineData("   ", null)]
    [InlineData(null, null)]
    public void Embed_url_is_extracted_from_a_url_or_iframe_code_and_must_be_https(string? input, string? expected)
    {
        Assert.Equal(expected, ReportEmbed.ExtractUrl(input));
    }

    [Fact]
    public async Task Everyone_can_list_reports_but_only_admins_can_change_them()
    {
        await using var db = TestDbContextFactory.Create();
        var viewer = As(db, AppRole.Viewer);
        var fullAccess = As(db, AppRole.FullAccess);

        Assert.Equal(200, StatusOf(await viewer.GetAll(default)));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(ReportsController), nameof(ReportsController.Create));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(ReportsController), nameof(ReportsController.Update));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(ReportsController), nameof(ReportsController.Reorder));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(ReportsController), nameof(ReportsController.Delete));
    }

    [Fact]
    public async Task Admin_creates_reports_which_are_appended_in_order_and_stores_the_extracted_url()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);

        var first = ValueOf(await admin.Create(Dto(" Accrual ", $"<iframe src=\"{Url}\"></iframe>", home: false), default));
        var second = ValueOf(await admin.Create(Dto("Cumulative", nav: false), default));

        Assert.Equal("Accrual", first.DisplayName);
        Assert.Equal(Url, first.EmbedUrl);
        Assert.False(first.ShowOnHome);
        Assert.Equal(1, first.SortOrder);
        Assert.Equal(2, second.SortOrder);
        Assert.False(second.ShowInNav);
        Assert.Equal(["Accrual", "Cumulative"], ValueOf(await admin.GetAll(default)).Select(r => r.DisplayName));
    }

    [Fact]
    public async Task Create_and_update_reject_a_missing_name_or_an_invalid_url()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);
        var report = ValueOf(await admin.Create(Dto("Accrual"), default));

        Assert.Equal(400, StatusOf(await admin.Create(Dto("  "), default)));
        Assert.Equal(400, StatusOf(await admin.Create(Dto("Bad", "http://insecure.example"), default)));
        Assert.Equal(400, StatusOf(await admin.Update(report.Id, Dto("Accrual", "nope"), default)));
        Assert.Equal(404, StatusOf(await admin.Update(999, Dto("x"), default)));
    }

    [Fact]
    public async Task Update_changes_the_fields_but_not_the_order()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);
        var report = ValueOf(await admin.Create(Dto("Accrual"), default));

        var updated = ValueOf(await admin.Update(report.Id, Dto("Accrual v2", "https://example.com/r", home: false, nav: false), default));

        Assert.Equal("Accrual v2", updated.DisplayName);
        Assert.Equal("https://example.com/r", updated.EmbedUrl);
        Assert.False(updated.ShowOnHome);
        Assert.False(updated.ShowInNav);
        Assert.Equal(report.SortOrder, updated.SortOrder);
    }

    [Fact]
    public async Task Reorder_renumbers_in_the_given_order_and_keeps_unlisted_reports_after_them()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);
        var a = ValueOf(await admin.Create(Dto("A"), default));
        var b = ValueOf(await admin.Create(Dto("B"), default));
        var c = ValueOf(await admin.Create(Dto("C"), default));

        var reordered = ValueOf(await admin.Reorder(new ReorderReportsDto([c.Id, a.Id]), default));

        Assert.Equal(["C", "A", "B"], reordered.Select(r => r.DisplayName));
        Assert.Equal([1, 2, 3], reordered.Select(r => r.SortOrder));
        Assert.Equal(["C", "A", "B"], ValueOf(await admin.GetAll(default)).Select(r => r.DisplayName));
        Assert.Equal(400, StatusOf(await admin.Reorder(new ReorderReportsDto([b.Id, 999]), default)));
    }

    [Fact]
    public async Task Icon_defaults_when_blank_and_can_be_chosen_and_changed()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);

        var plain = ValueOf(await admin.Create(Dto("Plain"), default));
        var chosen = ValueOf(await admin.Create(Dto("Chosen", icon: " Money "), default));
        var changed = ValueOf(await admin.Update(plain.Id, Dto("Plain", icon: "Globe"), default));

        Assert.Equal("DataBar", plain.Icon);
        Assert.Equal("Money", chosen.Icon);
        Assert.Equal("Globe", changed.Icon);
    }

    [Fact]
    public async Task Admin_only_reports_are_hidden_from_everyone_but_admins()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);
        await admin.Create(Dto("Public"), default);
        var secret = ValueOf(await admin.Create(Dto("Secret", adminOnly: true), default));

        Assert.True(secret.AdminOnly);
        Assert.Equal(["Public", "Secret"], ValueOf(await admin.GetAll(default)).Select(r => r.DisplayName));
        foreach (var role in new[] { AppRole.FullAccess, AppRole.Viewer })
            Assert.Equal(["Public"], ValueOf(await As(db, role).GetAll(default)).Select(r => r.DisplayName));
    }

    [Fact]
    public async Task Admin_can_flip_a_report_between_admin_only_and_everyone()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);
        var report = ValueOf(await admin.Create(Dto("Accrual"), default));

        Assert.True(ValueOf(await admin.Update(report.Id, Dto("Accrual", adminOnly: true), default)).AdminOnly);
        Assert.Empty(ValueOf(await As(db, AppRole.Viewer).GetAll(default)));
        Assert.False(ValueOf(await admin.Update(report.Id, Dto("Accrual"), default)).AdminOnly);
        Assert.Single(ValueOf(await As(db, AppRole.Viewer).GetAll(default)));
    }

    [Fact]
    public async Task A_built_in_report_can_be_created_without_an_embed_url_and_keeps_the_power_bi_button_setting()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);

        var plain = ValueOf(await admin.Create(new UpsertReportDto("Accrual (live)", "", null, false, true, true, "accrual"), default));
        Assert.Equal("Accrual", plain.BuiltInReport);
        Assert.Equal("", plain.EmbedUrl);
        Assert.True(plain.ShowPowerBiButton);

        var linked = ValueOf(await admin.Create(new UpsertReportDto("Accrual", Url, null, false, true, true, BuiltInReports.Accrual, false), default));
        Assert.Equal(Url, linked.EmbedUrl);
        Assert.False(linked.ShowPowerBiButton);

        var updated = ValueOf(await admin.Update(linked.Id, new UpsertReportDto("Accrual", Url, null, false, true, true, BuiltInReports.Accrual, true), default));
        Assert.True(updated.ShowPowerBiButton);
        var cleared = ValueOf(await admin.Update(linked.Id, Dto("Accrual"), default));
        Assert.Null(cleared.BuiltInReport);
    }

    [Theory]
    [InlineData("Accrual", "Accrual")]
    [InlineData("cumulative", "Cumulative")]
    [InlineData("ncssitesummary", "NcsSiteSummary")]
    [InlineData("NcsSites", "NcsSites")]
    [InlineData("NCSCLIENTINFORMATION", "NcsClientInformation")]
    public async Task Every_built_in_screen_can_be_chosen_in_any_letter_case(string requested, string stored)
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);

        Assert.Equal(stored, ValueOf(await admin.Create(new UpsertReportDto("Live", "", null, false, true, true, requested), default)).BuiltInReport);
    }

    [Fact]
    public async Task Built_in_reports_must_be_a_known_screen_and_a_plain_report_still_needs_its_embed_url()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);

        Assert.Equal(400, StatusOf(await admin.Create(new UpsertReportDto("x", "", null, false, true, true, "Nope"), default)));
        Assert.Equal(400, StatusOf(await admin.Create(Dto("x", ""), default)));
        Assert.Equal(400, StatusOf(await admin.Create(new UpsertReportDto("x", "http://insecure.example", null, false, true, true, BuiltInReports.Accrual), default)));
        Assert.Equal(0, await db.Reports.CountAsync());
    }

    [Fact]
    public async Task Delete_removes_the_report()
    {
        await using var db = TestDbContextFactory.Create();
        var admin = As(db, AppRole.Admin);
        var report = ValueOf(await admin.Create(Dto("Accrual"), default));

        Assert.Equal(204, StatusOf(await admin.Delete(report.Id, default)));
        Assert.Equal(0, await db.Reports.CountAsync());
        Assert.Equal(404, StatusOf(await admin.Delete(report.Id, default)));
    }
}
