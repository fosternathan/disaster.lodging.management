import { describe, expect, it } from 'vitest'
import type { Client, Contract, Hotel, LodgingRequest } from '../../api/types'
import { buildDrHotelRows } from './drHotels'

const AS_OF = '2026-12-10'
const hotels = [{ id: 1, name: 'Harbor Inn', city: 'Tampa', stateCode: 'FL' }] as unknown as Hotel[]
const contract = (over: Partial<Contract> = {}) =>
  ({ id: 41, contractId: 101, version: 0, hotelId: 1, status: 'Executed', endDate: '2026-12-20', singleRoomCount: 10, doubleRoomCount: 0, adaRoomCount: 0, ...over }) as unknown as Contract
const request = (over: Partial<LodgingRequest> = {}) =>
  ({ id: 51, hotelId: 1, clientId: 1, contractId: 41, status: 'Completed', actionType: 'New', numberSingleRoomsAssigned: 3, numberDoubleRoomsAssigned: 0, numberAdaRoomsAssigned: 0, ...over }) as unknown as LodgingRequest
const client = (checkOutDate: string | null) => [{ id: 1, checkOutDate }] as unknown as Client[]

const single = (contracts: Contract[], requests: LodgingRequest[], clients = client(null)) =>
  buildDrHotelRows(contracts, requests, hotels, clients, AS_OF)[0].availableSingle

describe('buildDrHotelRows dates', () => {
  it('frees a client\'s rooms once the check-out date has passed, not before', () => {
    expect(single([contract()], [request()], client('2026-12-09'))).toBe(10)
    expect(single([contract()], [request()], client('2026-12-10'))).toBe(7)
    expect(single([contract()], [request()], client('2026-12-15'))).toBe(7)
    expect(single([contract()], [request()])).toBe(7)
  })

  it('offers no rooms from a contract that has ended, up to and including its end date', () => {
    expect(single([contract({ endDate: '2026-12-10' })], [])).toBe(10)
    expect(single([contract({ endDate: '2026-12-09' })], [])).toBe(0)
  })

  it('does not take the rooms assigned on an ended contract away from a running one', () => {
    const contracts = [contract({ endDate: '2026-12-01' }), contract({ id: 42, contractId: 102 })]

    expect(single(contracts, [request()])).toBe(10)
    expect(single(contracts, [request({ contractId: 42 })])).toBe(7)
  })

  it('goes by the end date of the latest version of a contract', () => {
    const contracts = [contract({ endDate: '2026-12-01' }), contract({ id: 42, version: 1 })]

    // The request is still on the first version, which was extended.
    expect(single(contracts, [request()])).toBe(7)
  })
})
