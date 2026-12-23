using LodgingOps.Api.Controllers;
using LodgingOps.Application.Abstractions;
using LodgingOps.Application.Dtos;
using LodgingOps.Application.Mapping;
using LodgingOps.Domain.Entities;
using LodgingOps.Domain.Enums;
using LodgingOps.Infrastructure.Persistence;
using LodgingOps.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using static LodgingOps.Tests.Results;

namespace LodgingOps.Tests;

public class ContractTaxCalculationTests
{
    private static Contract Make(decimal rate = 0m, decimal? single = null, decimal? dbl = null, decimal? conference = null, params decimal[] additional) => new()
    {
        ContractId = 1,
        StartDate = new DateOnly(2026, 11, 1),
        EndDate = new DateOnly(2026, 11, 3),
        SingleRoomCount = 2,
        SingleRoomRate = 100m,
        DoubleRoomCount = 1,
        DoubleRoomRate = 150m,
        ConferenceRoomCount = 1,
        ConferenceRoomRate = 500m,
        DailyTaxRate = rate,
        SingleRoomDailyTax = single,
        DoubleRoomDailyTax = dbl,
        ConferenceRoomDailyTax = conference,
        AdditionalTaxes = additional.Select(a => new ContractTax { Amount = a }).ToList(),
        Hotel = new Hotel { Name = "Inn" },
        DisasterResponse = new DisasterResponse { DrNumber = 1, FiscalYear = 2026, Name = "D" },
    };

    [Fact]
    public void A_room_type_without_its_own_tax_uses_the_contract_tax_rate_and_with_none_entered_pays_nothing()
    {
        var c = Make(rate: 10m);
        Assert.Equal(10m, ContractTaxes.DailyTax(c, RoomType.Single));
        Assert.Equal(10m, ContractTaxes.DailyTax(c, RoomType.Conference));
        Assert.Equal(0m, ContractTaxes.DailyTax(Make(), RoomType.Double));
    }

    [Fact]
    public void A_room_types_own_daily_tax_replaces_the_contract_rate_for_that_type_only()
    {
        var c = Make(rate: 10m, single: 4m, conference: 0m);   // a typed 0 is an override, not "unset"
        Assert.Equal(4m, ContractTaxes.DailyTax(c, RoomType.Single));
        Assert.Equal(10m, ContractTaxes.DailyTax(c, RoomType.Double));
        Assert.Equal(0m, ContractTaxes.DailyTax(c, RoomType.Conference));
    }

    [Fact]
    public void Additional_taxes_are_added_to_every_room_type()
    {
        var c = Make(10m, 4m, null, null, 1.5m, 2m);
        Assert.Equal(7.5m, ContractTaxes.DailyTax(c, RoomType.Single));      // own 4 + 3.5
        Assert.Equal(13.5m, ContractTaxes.DailyTax(c, RoomType.Double));     // contract 10 + 3.5
        Assert.Equal(13.5m, ContractTaxes.DailyTax(c, RoomType.Conference));
    }

    [Fact]
    public void Per_night_cost_is_each_rooms_rate_plus_its_own_daily_tax_and_the_total_is_that_times_the_nights()
    {
        var c = Make(10m, 4m, null, null, 1m);
        // 2 x (100 + 4 + 1) + 1 x (150 + 10 + 1) + 1 x (500 + 10 + 1) = 210 + 161 + 511
        Assert.Equal(882m, ContractTaxes.RoomsPerNight(c));

        var t = ContractSigningTokens.Build(c);
        Assert.Equal("1764.00", t["TotalContractValue"]);   // x 2 nights
        Assert.Equal("5.00", t["SingleRoomTaxAmount"]);
        Assert.Equal("11.00", t["DoubleRoomTaxAmount"]);
        Assert.Equal("11.00", t["ConferenceRoomTaxAmount"]);
        Assert.Equal("plus tax", t["SingleRoomTaxStatus"]);
    }

    [Fact]
    public void A_room_type_with_no_tax_at_all_is_tax_exempt_while_the_others_are_not()
    {
        var t = ContractSigningTokens.Build(Make(0m, 0m, 3m));

        Assert.Equal("tax exempt", t["SingleRoomTaxStatus"]);
        Assert.Equal("0.00", t["SingleRoomTaxAmount"]);
        Assert.Equal("plus tax", t["DoubleRoomTaxStatus"]);
        Assert.Equal("tax exempt", t["ConferenceRoomTaxStatus"]);   // contract rate 0, nothing else
    }

    [Theory]
    [InlineData(true, "Yes")]
    [InlineData(false, "No")]
    public void Credit_card_billing_follows_the_payment_methods_card_option(bool paidByCard, string expected)
    {
        var contract = Make(0m, 0m, 0m);
        contract.PaymentMethod = "P-Card";
        Assert.Equal(expected, ContractSigningTokens.Build(contract, paidByCard: paidByCard)["CreditCardBilling"]);
    }
}

public class ContractTaxEndpointTests
{
    private sealed class FakeStorage : IDocumentStorageService
    {
        public Task<string> SaveAsync(int contractId, string fileName, Stream content, CancellationToken ct) => Task.FromResult("x");
        public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct) => Task.FromResult<Stream>(new MemoryStream());
        public Task DeleteAsync(string storagePath, CancellationToken ct) => Task.CompletedTask;
    }

    private static ContractsController Controller(ApplicationDbContext db) =>
        ContractsControllerFactory.Create(db, new TestCurrentUser(AppRole.FullAccess), new FakeStorage());

    private static UpsertContractDto Dto(int drId, int hotelId, decimal? single = null, List<ContractTaxInputDto>? taxes = null, decimal rate = 0m) =>
        new(drId, hotelId, ReservationType.Client, new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 5),
            2, 1, 0, 0, 100m, 150m, 0, 0, CancellationPolicy.Hours24, PaymentMethod.DirectBill,
            null, null, 0, 0, 0, false, rate, null, single, null, null, null, taxes);

    private static async Task<LookupValue> TaxType(ApplicationDbContext db, string name)
    {
        await LookupSeeder.EnsureDefaultsAsync(db);
        return await db.LookupValues.SingleAsync(l => l.Category == LookupCategory.TaxType && l.Name == name);
    }

    [Fact]
    public async Task City_state_and_local_are_the_default_tax_types_and_the_list_is_free_form()
    {
        await using var db = TestDbContextFactory.Create();
        await LookupSeeder.EnsureDefaultsAsync(db);

        var names = await db.LookupValues.Where(l => l.Category == LookupCategory.TaxType).Select(l => l.Name).ToListAsync();
        Assert.Equal(["City", "Local", "State"], names.Order());
    }

    [Fact]
    public async Task Per_room_taxes_and_additional_taxes_are_saved_and_returned_with_the_tax_type_name()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var city = await TaxType(db, "City");
        var local = await TaxType(db, "Local");

        var created = ValueOf(await Controller(db).Create(
            Dto(dr.Id, hotel.Id, single: 4m, taxes: [new(city.Id, 2.5m), new(local.Id, 1m)], rate: 10m), default));

        Assert.Equal(4m, created.SingleRoomDailyTax);
        Assert.Null(created.DoubleRoomDailyTax);                       // not set: the contract rate applies
        Assert.Equal(10m, created.DailyTaxRate);
        Assert.Equal([("City", 2.5m), ("Local", 1m)], created.AdditionalTaxes!.Select(t => (t.TaxTypeName, t.Amount)));

        var fetched = ValueOf(await Controller(db).GetById(created.Id, default));
        Assert.Equal(2, fetched.AdditionalTaxes!.Count);
    }

    [Fact]
    public async Task Saving_replaces_the_additional_taxes_and_leaves_them_alone_when_none_are_sent()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var city = await TaxType(db, "City");
        var state = await TaxType(db, "State");
        var created = ValueOf(await Controller(db).Create(Dto(dr.Id, hotel.Id, taxes: [new(city.Id, 2m)]), default));

        var replaced = ValueOf(await Controller(db).Update(created.Id, Dto(dr.Id, hotel.Id, taxes: [new(state.Id, 3m)]), default));
        Assert.Equal([("State", 3m)], replaced.AdditionalTaxes!.Select(t => (t.TaxTypeName, t.Amount)));

        var untouched = ValueOf(await Controller(db).Update(created.Id, Dto(dr.Id, hotel.Id, taxes: null), default));
        Assert.Single(untouched.AdditionalTaxes!);

        var cleared = ValueOf(await Controller(db).Update(created.Id, Dto(dr.Id, hotel.Id, taxes: []), default));
        Assert.Empty(cleared.AdditionalTaxes!);
        Assert.Empty(await db.ContractTaxes.ToListAsync());
    }

    [Fact]
    public async Task Negative_taxes_and_unknown_tax_types_are_rejected()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var hotel = Seed.Hotel(db);
        var city = await TaxType(db, "City");
        var petType = await db.LookupValues.FirstAsync(l => l.Category == LookupCategory.PetType);

        Assert.Equal(400, StatusOf(await Controller(db).Create(Dto(dr.Id, hotel.Id, single: -1m), default)));
        Assert.Equal(400, StatusOf(await Controller(db).Create(Dto(dr.Id, hotel.Id, taxes: [new(city.Id, -2m)]), default)));
        Assert.Equal(400, StatusOf(await Controller(db).Create(Dto(dr.Id, hotel.Id, taxes: [new(99999, 1m)]), default)));
        Assert.Equal(400, StatusOf(await Controller(db).Create(Dto(dr.Id, hotel.Id, taxes: [new(petType.Id, 1m)]), default))); // not a TaxType row
    }

    [Fact]
    public async Task An_amendment_carries_the_per_room_taxes_and_additional_taxes_forward()
    {
        await using var db = TestDbContextFactory.Create();
        var dr = Seed.DisasterResponse(db);
        var city = await TaxType(db, "City");
        var contract = Seed.Contract(db, dr, Seed.Hotel(db), contractId: 7, singleRooms: 3, doubleRooms: 2);
        contract.SingleRoomDailyTax = 4m;
        contract.AdditionalTaxes.Add(new ContractTax { TaxTypeId = city.Id, Amount = 2m });
        db.SaveChanges();
        Seed.LodgingRequest(db, dr, "123-26C-Smith-01", Seed.Client(db, dr), contract);

        var amended = ValueOf(await Controller(db).CreateAmendment(contract.Id,
            new CreateContractAmendmentDto(null, "", new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 9), LodgingRequestActionType.Extension, true, 0, 0), default));

        Assert.Equal(4m, amended.SingleRoomDailyTax);
        Assert.Equal([("City", 2m)], amended.AdditionalTaxes!.Select(t => (t.TaxTypeName, t.Amount)));
    }
}
