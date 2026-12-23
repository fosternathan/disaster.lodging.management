using LodgingOps.Domain.Entities;

namespace LodgingOps.Application.Mapping;

public enum RoomType { Single, Double, Ada, Conference }

/// <summary>
/// The daily tax and per-night cost of a Contract. A room type's daily tax is its own override when one is set, otherwise the
/// contract's daily tax rate (0 when none is entered), plus every additional tax (city, state, local, ...), which applies to every room type.
/// Requires <c>AdditionalTaxes</c> to be loaded.
/// </summary>
public static class ContractTaxes
{
    public static decimal AdditionalTotal(Contract c) => c.AdditionalTaxes.Sum(t => t.Amount);

    /// <summary>The room type's own daily tax if one was entered, else the contract's daily tax rate.</summary>
    public static decimal BaseDailyTax(Contract c, RoomType type) =>
        (type switch
        {
            RoomType.Single => c.SingleRoomDailyTax,
            RoomType.Double => c.DoubleRoomDailyTax,
            RoomType.Ada => c.AdaRoomDailyTax,
            _ => c.ConferenceRoomDailyTax,
        }) ?? c.DailyTaxRate;

    /// <summary>Total daily tax for one room of this type: base daily tax plus all additional taxes.</summary>
    public static decimal DailyTax(Contract c, RoomType type) => BaseDailyTax(c, type) + AdditionalTotal(c);

    /// <summary>Per-night room cost: every room type's count x (rate + its daily tax).</summary>
    public static decimal RoomsPerNight(Contract c) =>
        c.SingleRoomCount * (c.SingleRoomRate + DailyTax(c, RoomType.Single))
        + c.DoubleRoomCount * (c.DoubleRoomRate + DailyTax(c, RoomType.Double))
        + c.AdaRoomCount * (c.AdaRoomRate + DailyTax(c, RoomType.Ada))
        + c.ConferenceRoomCount * (c.ConferenceRoomRate + DailyTax(c, RoomType.Conference));
}
