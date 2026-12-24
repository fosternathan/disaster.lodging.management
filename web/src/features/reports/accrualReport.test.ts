import { describe, expect, it } from 'vitest'
import type { Contract, DisasterResponse, Hotel } from '../../api/types'
import { NO_ACCRUAL_FILTERS, buildAccrualRows, daysBetween, filterAccrualRows, sumAccrual, todayIso } from './accrualReport'

const dr = { id: 7, name: 'Winter Storm', droNumber: '789-25' } as DisasterResponse

function contract(over: Partial<Contract>): Contract {
  return {
    id: 1, contractId: 1, version: 0, disasterResponseId: 7, hotelId: 3, hotelName: 'Seaside Inn', reservationType: 'Client', status: 'Executed',
    startDate: '2026-11-01', endDate: '2026-11-11',
    singleRoomCount: 2, doubleRoomCount: 0, adaRoomCount: 0, conferenceRoomCount: 0,
    singleRoomRate: 100, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0, dailyTaxRate: 10, staffRequestNumbers: [],
    ...over,
  } as Contract
}

describe('daysBetween / todayIso', () => {
  it('counts whole days, negative when going backwards, across month ends and daylight saving', () => {
    expect(daysBetween('2026-11-01', '2026-11-30')).toBe(29)
    expect(daysBetween('2026-11-30', '2026-11-01')).toBe(-29)
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2)
    expect(daysBetween('2026-11-01', '2026-11-01')).toBe(0)
  })

  it('formats the local date with zero padding', () => {
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})

describe('buildAccrualRows', () => {
  it('computes nights, per-night cost (rate + tax), contract cost and room nights', () => {
    const [row] = buildAccrualRows([contract({})], [dr], [], '2026-10-01')
    expect(row).toMatchObject({ fullName: '1-0', droNumber: '789-25', drName: 'Winter Storm', nights: 10, totalRooms: 2, perNightCost: 220, contractCost: 2200, roomNights: 20 })
  })

  it('counts only the nights that have passed: none before the start, partial during, all after the end', () => {
    const c = contract({})
    expect(buildAccrualRows([c], [dr], [], '2026-10-31')[0]).toMatchObject({ costToDate: 0, roomNightsToDate: 0 })
    expect(buildAccrualRows([c], [dr], [], '2026-11-01')[0]).toMatchObject({ costToDate: 0, roomNightsToDate: 0 })
    expect(buildAccrualRows([c], [dr], [], '2026-11-04')[0]).toMatchObject({ costToDate: 660, roomNightsToDate: 6 })
    expect(buildAccrualRows([c], [dr], [], '2027-01-01')[0]).toMatchObject({ costToDate: 2200, roomNightsToDate: 20 })
  })

  it("uses a room type's own daily tax and adds additional taxes", () => {
    const [row] = buildAccrualRows([contract({ singleRoomDailyTax: 0, additionalTaxes: [{ taxTypeId: 1, amount: 5 }] })], [dr], [], '2026-10-01')
    expect(row.perNightCost).toBe(2 * (100 + 0 + 5))
  })

  it('never reports negative nights when the end is before the start', () => {
    const [row] = buildAccrualRows([contract({ startDate: '2026-11-10', endDate: '2026-11-01' })], [dr], [], '2026-12-01')
    expect(row).toMatchObject({ nights: 0, contractCost: 0, costToDate: 0 })
  })

  it('leaves voided versions out', () => {
    expect(buildAccrualRows([contract({ status: 'Voided' })], [dr], [], '2026-11-05')).toEqual([])
  })

  it('compares an amendment with the previous version of the same contract', () => {
    const v0 = contract({ id: 1, version: 0 })
    const v1 = contract({ id: 2, version: 1, startDate: '2026-11-11', endDate: '2026-11-21', singleRoomCount: 3, doubleRoomCount: 1, doubleRoomRate: 120 })
    const rows = buildAccrualRows([v0, v1], [dr], [], '2026-10-01')
    const original = rows.find((r) => r.version === 0)!
    const amended = rows.find((r) => r.version === 1)!
    expect(original).toMatchObject({ costChange: null, singleRoomChange: null, finalEndDate: '2026-11-21' })
    expect(amended).toMatchObject({ singleRoomChange: 1, doubleRoomChange: 1, adaRoomChange: 0, conferenceRoomChange: 0 })
    expect(amended.costChange).toBe(amended.contractCost - original.contractCost)
    expect(amended.costChange).toBe(amended.lineCost)
  })

  it('still compares rooms with the previous version when it was voided, but charges the next one in full', () => {
    const v0 = contract({ id: 1, version: 0, status: 'Voided' })
    const v1 = contract({ id: 2, version: 1, singleRoomCount: 5 })
    const rows = buildAccrualRows([v0, v1], [dr], [], '2026-10-01')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ singleRoomChange: 3, contractCost: 5500, costChange: null })
  })

  // Original: 2 rooms, Nov 1-11. Cancel one room from Nov 5. Extend the one room to Nov 15.
  const chain = [
    contract({ id: 1, version: 0, endDate: '2026-11-05' }),
    contract({ id: 2, version: 1, startDate: '2026-11-05', endDate: '2026-11-11', singleRoomCount: 1 }),
    contract({ id: 3, version: 2, startDate: '2026-11-11', endDate: '2026-11-15', singleRoomCount: 1 }),
  ]

  it('keeps running totals of cost, night exposure and change across versions', () => {
    const rows = buildAccrualRows(chain, [dr], [], '2026-10-01')
    // Original: 2 x 110 x 14 nights. Cancellation: -110 x 10 nights. Extension: same rooms, so nothing more.
    expect(rows.map((r) => r.lineCost)).toEqual([3080, -1100, 0])
    expect(rows.map((r) => r.contractCost)).toEqual([3080, 1980, 1980])
    expect(rows.map((r) => r.roomNights)).toEqual([28, 18, 18])
    expect(rows.map((r) => r.costChange)).toEqual([null, -1100, -1100])
    // The total is what the contract costs: 2 rooms x 4 nights + 1 room x 10 nights
    expect(sumAccrual(rows)).toMatchObject({ contractCost: 1980, roomNights: 18 })
  })

  it('counts to date only until the next version starts', () => {
    const rows = buildAccrualRows(chain, [dr], [], '2026-12-01')
    expect(rows.map((r) => r.roomNightsToDate)).toEqual([8, 6, 4])
    expect(sumAccrual(rows).costToDate).toBe(1980)
  })

  it('stops an overlapped version at the next start, and charges a gap', () => {
    const toDate = (nextStart: string) =>
      buildAccrualRows([contract({ id: 1 }), contract({ id: 2, version: 1, startDate: nextStart, endDate: '2026-11-21' })], [dr], [], '2027-01-01')[0].roomNightsToDate
    expect(toDate('2026-11-08')).toBe(14)
    expect(toDate('2026-11-13')).toBe(24)
  })

  it('charges a version that only extends the stay earlier for its own nights', () => {
    const rows = buildAccrualRows(
      [contract({ id: 1 }), contract({ id: 2, version: 1, startDate: '2026-10-29', endDate: '2026-11-01' })],
      [dr],
      [],
      '2027-01-01',
    )
    expect(rows.map((r) => r.lineCost)).toEqual([2200, 660])
    expect(rows.map((r) => r.contractCost)).toEqual([2200, 2860])
    expect(rows.map((r) => r.roomNightsToDate)).toEqual([20, 6])
  })

  it('lists each VCN number once across all versions of a contract', () => {
    const rows = buildAccrualRows(
      [contract({ id: 1, version: 0, staffRequestNumbers: ['789-0001', '789-0002'] }), contract({ id: 2, version: 1, staffRequestNumbers: ['789-0002'] })],
      [dr],
      [],
      '2026-10-01',
    )
    expect(rows.map((r) => r.vcnNumbers)).toEqual(['789-0001, 789-0002', '789-0001, 789-0002'])
  })

  it('tolerates a contract whose disaster response is unknown', () => {
    const [row] = buildAccrualRows([contract({ disasterResponseId: 99 })], [dr], [], '2026-10-01')
    expect(row).toMatchObject({ droNumber: '', drName: '' })
  })
})

describe('sumAccrual', () => {
  it('totals cost, cost to date and room nights, and is zero for no rows', () => {
    const rows = buildAccrualRows([contract({ id: 1, contractId: 1 }), contract({ id: 2, contractId: 2 })], [dr], [], '2026-11-04')
    expect(sumAccrual(rows)).toEqual({ contractCost: 4400, costToDate: 1320, roomNights: 40, roomNightsToDate: 12 })
    expect(sumAccrual([])).toEqual({ contractCost: 0, costToDate: 0, roomNights: 0, roomNightsToDate: 0 })
  })
})

describe('hotel and slicer fields', () => {
  const hotel = { id: 3, name: 'Seaside Inn', addressLine1: '1 Beach Rd', city: 'Tampa', stateCode: 'FL', zipCode: '33601' } as Hotel

  it('adds the hotel number and address and the DRO slicer label, and flags conference rooms', () => {
    const [plain, conf] = buildAccrualRows([contract({ id: 1, contractId: 1 }), contract({ id: 2, contractId: 2, conferenceRoomCount: 1 })], [dr], [hotel], '2026-10-01')
    expect(plain).toMatchObject({ hotelId: 3, hotelAddress: '1 Beach Rd, Tampa, FL 33601', drFullName: '789-25 Winter Storm', hasConferenceRooms: 'No' })
    expect(conf.hasConferenceRooms).toBe('Yes')
  })

  it('falls back to the hotel list for the name and tolerates an unknown hotel', () => {
    const [a] = buildAccrualRows([contract({ hotelName: null })], [dr], [hotel], '2026-10-01')
    const [b] = buildAccrualRows([contract({ hotelName: null, hotelId: 99 })], [dr], [hotel], '2026-10-01')
    expect(a.hotelName).toBe('Seaside Inn')
    expect(b).toMatchObject({ hotelName: '', hotelAddress: '' })
  })
})

describe('filterAccrualRows (the three Power BI slicers)', () => {
  const rows = buildAccrualRows(
    [
      contract({ id: 1, contractId: 1, disasterResponseId: 7, reservationType: 'Client' }),
      contract({ id: 2, contractId: 2, disasterResponseId: 8, reservationType: 'Staff', conferenceRoomCount: 2 }),
      contract({ id: 3, contractId: 3, disasterResponseId: 7, reservationType: 'Staff' }),
    ],
    [dr],
    [],
    '2026-10-01',
  )
  const ids = (f: Partial<typeof NO_ACCRUAL_FILTERS>) => filterAccrualRows(rows, { ...NO_ACCRUAL_FILTERS, ...f }).map((r) => r.id)

  it('keeps everything when nothing is selected', () => {
    expect(ids({})).toEqual([1, 2, 3])
  })

  it('filters by disaster response, reservation type and conference rooms, alone and together', () => {
    expect(ids({ disasterResponseIds: new Set([7]) })).toEqual([1, 3])
    expect(ids({ reservationTypes: new Set(['Staff']) })).toEqual([2, 3])
    expect(ids({ hasConferenceRooms: new Set(['Yes'] as const) })).toEqual([2])
    expect(ids({ disasterResponseIds: new Set([7]), reservationTypes: new Set(['Staff']) })).toEqual([3])
    expect(ids({ disasterResponseIds: new Set([99]) })).toEqual([])
  })
})

describe('report date (historical view)', () => {
  it('moves cost to date with the chosen date, and a date before the start shows nothing accrued', () => {
    const c = contract({})
    const at = (d: string) => buildAccrualRows([c], [dr], [], d)[0]
    expect(at('2026-11-03').costToDate).toBe(440)
    expect(at('2026-11-08').costToDate).toBe(1540)
    expect(at('2026-01-01').costToDate).toBe(0)
    expect(at('2026-11-03').contractCost).toBe(at('2026-11-08').contractCost)
  })
})
