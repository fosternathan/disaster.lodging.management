import { describe, expect, it } from 'vitest'
import { contractTotals, roomDailyTax } from './contractTotals'

const base = {
  singleRoomCount: 2, doubleRoomCount: 1, adaRoomCount: 1, conferenceRoomCount: 1,
  singleRoomRate: 100, doubleRoomRate: 150, adaRoomRate: 120, conferenceRoomRate: 500,
  dailyTaxRate: 10,
}

describe('contractTotals', () => {
  it('uses the contract daily tax rate for every room type that has no tax of its own', () => {
    const t = contractTotals(base, 1)
    expect(t.roomSubtotal).toBe(970)
    expect(t.dailyTax).toBe(50) // 5 rooms x 10, conference included
    expect(t.dailyTotal).toBe(1020)
  })

  it('multiplies the per-night cost by the number of nights', () => {
    expect(contractTotals(base, 7).grandTotal).toBe(7140)
  })

  it('is just the room cost when no tax is entered', () => {
    expect(contractTotals({ ...base, dailyTaxRate: 0 }, 2).grandTotal).toBe(1940)
  })

  it("replaces the contract rate with a room type's own daily tax, and a typed 0 counts", () => {
    const t = contractTotals({ ...base, singleRoomDailyTax: 4, conferenceRoomDailyTax: 0 }, 1)
    expect(roomDailyTax({ ...base, singleRoomDailyTax: 4 }, 'single')).toBe(4)
    expect(roomDailyTax({ ...base, singleRoomDailyTax: 4 }, 'double')).toBe(10)
    expect(t.dailyTax).toBe(2 * 4 + 10 + 10 + 0) // single 4, double 10, ada 10, conference 0
  })

  it('adds every additional tax to every room type', () => {
    const c = { ...base, singleRoomDailyTax: 4, additionalTaxes: [{ amount: 1.5 }, { amount: 2 }] }
    expect(roomDailyTax(c, 'single')).toBe(7.5)
    expect(roomDailyTax(c, 'conference')).toBe(13.5)
    expect(contractTotals(c, 1).dailyTax).toBe(2 * 7.5 + 13.5 + 13.5 + 13.5)
  })
})
