using LodgingOps.Api.Controllers;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Services;

namespace LodgingOps.Tests;

public class DeletedItemsTests
{
    private static DeletedItemsController Controller(LodgingOps.Infrastructure.Persistence.ApplicationDbContext db, AppRole role = AppRole.Admin) =>
        new(db, new TestCurrentUser(role, "boss@x.org"), new SecurityEventLog(db));

    [Fact]
    public async Task Only_admins_can_see_or_restore_deleted_items()
    {
        using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db);
        hotel.IsHidden = true;
        await db.SaveChangesAsync();

        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(DeletedItemsController), nameof(DeletedItemsController.GetAll));
        await PolicyAssert.Forbids(AppRole.FullAccess, typeof(DeletedItemsController), nameof(DeletedItemsController.Restore));
    }

    [Fact]
    public async Task Deleted_items_are_listed_with_what_they_are_and_when_they_were_hidden()
    {
        using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db, "Old Inn");
        hotel.IsHidden = true;
        hotel.HiddenAtUtc = DateTime.UtcNow;
        hotel.HiddenBy = "boss@x.org";
        await db.SaveChangesAsync();

        var list = Results.ValueOf(await Controller(db).GetAll(default));

        var item = Assert.Single(list);
        Assert.Equal("hotel", item.Type);
        Assert.Equal("Old Inn", item.Label);
        Assert.Equal("boss@x.org", item.HiddenBy);
    }

    [Fact]
    public async Task Restoring_brings_a_hidden_item_back_and_it_leaves_the_deleted_list()
    {
        using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db);
        hotel.IsHidden = true;
        await db.SaveChangesAsync();

        Assert.Equal(204, Results.StatusOf(await Controller(db).Restore(DeletedItemsController.Hotel, hotel.Id, default)));

        Assert.False(db.Hotels.Single().IsHidden);
        Assert.Empty(Results.ValueOf(await Controller(db).GetAll(default)));
    }

    [Fact]
    public async Task A_contract_cannot_be_restored_over_a_visible_contract_with_the_same_number_and_version()
    {
        using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var deleted = Seed.Contract(db, dr, hotel, contractId: 7, version: 0);
        deleted.IsHidden = true;
        await db.SaveChangesAsync();
        Seed.Contract(db, dr, hotel, contractId: 7, version: 0);

        Assert.Equal(409, Results.StatusOf(await Controller(db).Restore(DeletedItemsController.Contract, deleted.Id, default)));
        Assert.True(db.Contracts.Find(deleted.Id)!.IsHidden);
    }

    [Fact]
    public async Task Hidden_records_are_not_returned_by_the_screens_that_list_them()
    {
        using var db = TestDbContextFactory.Create();
        var hotel = Seed.Hotel(db, "Gone");
        hotel.IsHidden = true;
        await db.SaveChangesAsync();

        Assert.Equal(404, Results.StatusOf(await new HotelsController(db, new TestCurrentUser(), null!).GetById(hotel.Id, default)));
    }
}
