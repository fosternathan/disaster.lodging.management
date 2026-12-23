import { describe, expect, it } from 'vitest'
import type { Contract, DisasterResponse, Hotel } from '../../api/types'
import { buildCumulativeRows, filterCumulativeRows } from './cumulativeReport'

const dr = { id: 7, name: 'Winter Storm', droNumber: '789-25' } as DisasterResponse
const hotel = { id: 3, name: 'Seaside Inn' } as Hotel

function contract(over: Partial<Contract>): Contract {
  return {
    id: 1, contractId: 1, version: 0, disasterResponseId: 7, hotelId: 3, hotelName: 'Seaside Inn', status: 'Executed',
    startDate: '2026-11-01', endDate: '2026-11-11',
    singleRoomCount: 5, doubleRoomCount: 3, adaRoomCount: 1, conferenceRoomCount: 0,
    singleRoomRate: 90, doubleRoomRate: 110, adaRoomRate: 100, conferenceRoomRate: 0, dailyTaxRate: 8, dailyPetFee: 20, dailyParkingFee: 10,
    ...over,
  } as Contract
}

describe('buildCumulativeRows', () => {
  it('gives one row per contract with the original rooms, rates and fees', () => {
    const [row] = buildCumulativeRows([contract({})], [dr], [hotel])
    expect(row).toMatchObject({
      contractId: 1, droNumber: '789-25', drFullName: '789-25 Winter Storm', hotelId: 3, hotelName: 'Seaside Inn', startDate: '2026-11-01', endDate: '2026-11-11',
      originalSingleRooms: 5, originalDoubleRooms: 3, originalAdaRooms: 1, singleRoomRate: 90, doubleRoomRate: 110, adaRoomRate: 100, dailyTaxRate: 8, dailyPetFee: 20, dailyParkingFee: 10,
      cancelledSingleRooms: 0, cancelledDoubleRooms: 0, cancelledAdaRooms: 0,
    })
  })

  it('rolls amendments up: first start, last end, original rooms, and rooms cancelled', () => {
    const rows = buildCumulativeRows(
      [
        contract({ id: 1, version: 0 }),
        contract({ id: 2, version: 1, startDate: '2026-11-11', endDate: '2026-11-20', singleRoomCount: 3, doubleRoomCount: 4, adaRoomCount: 1 }),
        contract({ id: 3, version: 2, startDate: '2026-11-20', endDate: '2026-12-01', singleRoomCount: 2, doubleRoomCount: 2, adaRoomCount: 0, singleRoomRate: 95 }),
      ],
      [dr],
      [hotel],
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      startDate: '2026-11-01', endDate: '2026-12-01', originalSingleRooms: 5, originalDoubleRooms: 3, originalAdaRooms: 1,
      // v1 drops 2 singles, adds a double (not counted); v2 drops 1 single, 2 doubles and the ADA room
      cancelledSingleRooms: 3, cancelledDoubleRooms: 2, cancelledAdaRooms: 1,
      // rates come from the latest version
      singleRoomRate: 95,
    })
  })

  it('leaves voided versions out, and a contract that is only voided disappears', () => {
    const rows = buildCumulativeRows(
      [
        contract({ id: 1, contractId: 1, version: 0 }),
        contract({ id: 2, contractId: 1, version: 1, status: 'Voided', singleRoomCount: 0 }),
        contract({ id: 3, contractId: 2, version: 0, status: 'Voided' }),
      ],
      [dr],
      [hotel],
    )
    expect(rows.map((r) => r.contractId)).toEqual([1])
    expect(rows[0]).toMatchObject({ endDate: '2026-11-11', cancelledSingleRooms: 0 })
  })

  it('falls back to the hotel list for the name and tolerates unknown references', () => {
    const [a] = buildCumulativeRows([contract({ hotelName: null })], [dr], [hotel])
    const [b] = buildCumulativeRows([contract({ hotelName: null, hotelId: 99, disasterResponseId: 99 })], [dr], [hotel])
    expect(a.hotelName).toBe('Seaside Inn')
    expect(b).toMatchObject({ hotelName: '', droNumber: '', drFullName: '' })
  })
})

describe('filterCumulativeRows', () => {
  const rows = buildCumulativeRows([contract({ id: 1, contractId: 1, disasterResponseId: 7 }), contract({ id: 2, contractId: 2, disasterResponseId: 8 })], [dr], [hotel])

  it('keeps everything when no DRO is selected, otherwise only the selected ones', () => {
    expect(filterCumulativeRows(rows, new Set()).map((r) => r.contractId)).toEqual([1, 2])
    expect(filterCumulativeRows(rows, new Set([8])).map((r) => r.contractId)).toEqual([2])
    expect(filterCumulativeRows(rows, new Set([99]))).toEqual([])
  })
})
