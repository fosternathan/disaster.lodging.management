export interface ContractTotalsInput {
  singleRoomCount: number
  doubleRoomCount: number
  adaRoomCount: number
  conferenceRoomCount: number
  singleRoomRate: number
  doubleRoomRate: number
  adaRoomRate: number
  conferenceRoomRate: number
  dailyTaxRate: number
  /** A room type's own daily tax; null/absent = use dailyTaxRate. */
  singleRoomDailyTax?: number | null
  doubleRoomDailyTax?: number | null
  adaRoomDailyTax?: number | null
  conferenceRoomDailyTax?: number | null
  /** City, state, local, ... Added to every room type's daily tax. */
  additionalTaxes?: { amount: number }[]
}

export type RoomTaxType = 'single' | 'double' | 'ada' | 'conference'

/** Daily tax for one room of a type: its own override if set, else the contract's daily tax rate, plus every additional tax. */
export function roomDailyTax(c: ContractTotalsInput, type: RoomTaxType): number {
  const own = { single: c.singleRoomDailyTax, double: c.doubleRoomDailyTax, ada: c.adaRoomDailyTax, conference: c.conferenceRoomDailyTax }[type]
  const additional = (c.additionalTaxes ?? []).reduce((sum, t) => sum + (t.amount || 0), 0)
  return (own ?? c.dailyTaxRate) + additional
}

/** Per-night cost: every room type's count x (rate + its own daily tax). The grand total is that times the nights. */
export function contractTotals(c: ContractTotalsInput, nights: number) {
  const roomSubtotal =
    c.singleRoomCount * c.singleRoomRate + c.doubleRoomCount * c.doubleRoomRate +
    c.adaRoomCount * c.adaRoomRate + c.conferenceRoomCount * c.conferenceRoomRate
  const dailyTax =
    c.singleRoomCount * roomDailyTax(c, 'single') + c.doubleRoomCount * roomDailyTax(c, 'double') +
    c.adaRoomCount * roomDailyTax(c, 'ada') + c.conferenceRoomCount * roomDailyTax(c, 'conference')
  const dailyTotal = roomSubtotal + dailyTax
  return { roomSubtotal, dailyTax, dailyTotal, grandTotal: dailyTotal * nights }
}
