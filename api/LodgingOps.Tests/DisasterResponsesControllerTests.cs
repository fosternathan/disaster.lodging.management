using LodgingOps.Api.Controllers;
using LodgingOps.Application.Dtos;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class DisasterResponsesControllerTests
{
    internal static UpsertDisasterResponseDto Dto(int drNumber = 123, int fiscalYear = 2026, string name = "Hurricane",
        DisasterResponseStatus status = DisasterResponseStatus.Open) => new(name, drNumber, fiscalYear, status);

    [Theory]
    [InlineData(123, 2026, "123-26")]
    [InlineData(789, 2025, "789-25")]
    [InlineData(5, 2005, "5-05")]
    [InlineData(42, 2100, "42-00")]
    public void DroNumber_is_calculated_from_dr_number_and_two_digit_fiscal_year(int drNumber, int fiscalYear, string expected)
    {
        Assert.Equal(expected, new DisasterResponse { DrNumber = drNumber, FiscalYear = fiscalYear }.DroNumber);
    }

    [Fact]
    public async Task Create_returns_the_calculated_dro_number()
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new DisasterResponsesController(db, new TestCurrentUser(AppRole.Admin));

        var result = await controller.Create(Dto(456, 2026), default);

        Assert.Equal(201, StatusOf(result));
        Assert.Equal("456-26", ValueOf(result).DroNumber);
    }

    [Fact]
    public async Task Update_recalculates_dro_number_when_dr_number_or_fiscal_year_change()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db, 123, 2025);
        var controller = new DisasterResponsesController(db, new TestCurrentUser(AppRole.Admin));

        var result = await controller.Update(dr.Id, Dto(124, 2026), default);

        Assert.Equal("124-26", ValueOf(result).DroNumber);
    }

    [Theory]
    [InlineData(AppRole.Viewer)]
    [InlineData(AppRole.FullAccess)]
    public async Task Create_update_delete_and_feature_flags_are_admin_only(AppRole role)
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = new DisasterResponsesController(db, new TestCurrentUser(role));

        await PolicyAssert.Forbids(role, typeof(DisasterResponsesController), nameof(DisasterResponsesController.Create));
        await PolicyAssert.Forbids(role, typeof(DisasterResponsesController), nameof(DisasterResponsesController.Update));
        await PolicyAssert.Forbids(role, typeof(DisasterResponsesController), nameof(DisasterResponsesController.Delete));
        await PolicyAssert.Forbids(role, typeof(DisasterResponsesController), nameof(DisasterResponsesController.SetFeatureFlag));
    }

    [Theory]
    [InlineData("", 1, 2026, "Name is required.")]
    [InlineData("Storm", 0, 2026, "DR Number is required.")]
    [InlineData("Storm", 1, 0, "Fiscal Year is required.")]
    public async Task Create_validates_required_fields(string name, int drNumber, int fiscalYear, string message)
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new DisasterResponsesController(db, new TestCurrentUser());

        var result = await controller.Create(Dto(drNumber, fiscalYear, name), default);

        Assert.Equal(400, StatusOf(result));
        Assert.Equal(message, MessageOf(result));
    }

    [Fact]
    public async Task Create_rejects_a_duplicate_dr_number_and_fiscal_year()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, 123, 2026);
        var controller = new DisasterResponsesController(db, new TestCurrentUser());

        var result = await controller.Create(Dto(123, 2026), default);

        Assert.Equal(409, StatusOf(result));
        Assert.Contains("already exists", MessageOf(result));
    }

    [Fact]
    public async Task Same_dr_number_in_a_different_fiscal_year_is_allowed()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, 123, 2025);
        var controller = new DisasterResponsesController(db, new TestCurrentUser());

        Assert.Equal(201, StatusOf(await controller.Create(Dto(123, 2026), default)));
    }

    [Fact]
    public async Task Update_rejects_colliding_with_another_response_but_allows_keeping_its_own_numbers()
    {
        await using var db = TestDbContextFactory.Create();
        var first = Seed.DisasterResponse(db, 100, 2026);
        Seed.DisasterResponse(db, 200, 2026);
        var controller = new DisasterResponsesController(db, new TestCurrentUser());

        Assert.Equal(409, StatusOf(await controller.Update(first.Id, Dto(200, 2026), default)));
        Assert.Equal(200, StatusOf(await controller.Update(first.Id, Dto(100, 2026, "Renamed"), default)));
    }

    [Fact]
    public async Task Update_and_delete_return_not_found_for_unknown_ids()
    {
        await using var db = TestDbContextFactory.Create();
        var controller = new DisasterResponsesController(db, new TestCurrentUser());

        Assert.Equal(404, StatusOf(await controller.Update(999, Dto(), default)));
        Assert.Equal(404, StatusOf(await controller.Delete(999, default)));
        Assert.Equal(404, StatusOf(await controller.GetById(999, default)));
    }

    [Fact]
    public async Task Delete_is_blocked_while_clients_requests_or_contracts_are_attached()
    {
        await using var db = TestDbContextFactory.Create();
        var withClient = Seed.DisasterResponse(db, 1);
        Seed.Client(db, withClient);
        var withRequest = Seed.DisasterResponse(db, 2);
        Seed.LodgingRequest(db, withRequest, "2-26-0001");
        var withContract = Seed.DisasterResponse(db, 3);
        Seed.Contract(db, withContract, Seed.Hotel(db));
        var controller = new DisasterResponsesController(db, new TestCurrentUser());

        foreach (var dr in new[] { withClient, withRequest, withContract })
        {
            var result = await controller.Delete(dr.Id, default);
            Assert.Equal(409, StatusOf(result));
            Assert.Equal("Cannot delete a Disaster Response with Clients, Lodging Requests, or Contracts attached.", MessageOf(result));
        }
        Assert.Equal(3, db.DisasterResponses.Count());
    }

    [Fact]
    public async Task Delete_removes_an_unused_disaster_response()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = new DisasterResponsesController(db, new TestCurrentUser());

        Assert.Equal(204, StatusOf(await controller.Delete(dr.Id, default)));
        Assert.Empty(db.DisasterResponses);
    }

    [Fact]
    public async Task SetFeatureFlag_adds_then_updates_a_flag()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var controller = new DisasterResponsesController(db, new TestCurrentUser());

        var added = ValueOf(await controller.SetFeatureFlag(dr.Id, new SetFeatureFlagDto("NcsFormImport", true), default));
        var updated = ValueOf(await controller.SetFeatureFlag(dr.Id, new SetFeatureFlagDto("NcsFormImport", false), default));

        Assert.True(Assert.Single(added.FeatureFlags).IsEnabled);
        Assert.False(Assert.Single(updated.FeatureFlags).IsEnabled);
        Assert.Single(db.DisasterResponseFeatureFlags);
    }

    [Fact]
    public async Task GetAll_returns_every_disaster_response_with_its_flags()
    {
        await using var db = TestDbContextFactory.Create();
        Seed.DisasterResponse(db, 1);
        Seed.DisasterResponse(db, 2);
        var controller = new DisasterResponsesController(db, new TestCurrentUser(AppRole.Viewer));

        var all = ValueOf(await controller.GetAll(default));

        Assert.Equal(["1-26", "2-26"], all.Select(d => d.DroNumber).Order());
    }
}
