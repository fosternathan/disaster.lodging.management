import { describe, expect, it } from 'vitest'
import type { Client, Contract, DisasterResponse, Hotel, LodgingRequest } from '../../api/types'
import { buildNcsClients, buildNcsSiteSummary, buildNcsSites, filterByDisasterResponse, type NcsInputs } from './ncsReport'

const dr = { id: 7, name: 'Winter Storm', droNumber: '789-25' } as DisasterResponse
const hotel = { id: 3, name: 'Seaside Inn', contactEmail: 'front@seaside.test', addressLine1: '1 Beach Rd', city: 'Tampa', stateCode: 'FL', zipCode: '33601', contactName: 'Pat', contactPhone: '555-0100' } as Hotel

// $100 single, $120 double, tax $10 -> single night 110, double night 130
const contract = (over: Partial<Contract> = {}) =>
  ({
    id: 10, contractId: 1, version: 0, disasterResponseId: 7, hotelId: 3, hotelName: 'Seaside Inn', status: 'Executed', startDate: '2026-11-01', endDate: '2026-11-11',
    singleRoomCount: 5, doubleRoomCount: 3, adaRoomCount: 1, conferenceRoomCount: 0, singleRoomRate: 100, doubleRoomRate: 120, adaRoomRate: 100, conferenceRoomRate: 0,
    dailyTaxRate: 10, dailyPetFee: 15, dailyParkingFee: 0, ...over,
  }) as Contract

const request = (over: Partial<LodgingRequest> = {}) =>
  ({
    id: 1, requestId: 'R-1', disasterResponseId: 7, clientId: 1, hotelId: 3, contractId: 10, status: 'Completed', actionType: 'New', requestDate: '2026-11-01',
    numberSingleRoomsAssigned: 2, numberDoubleRoomsAssigned: 0, numberAdaRoomsAssigned: 0, numberConferenceRoomsAssigned: 0, ...over,
  }) as LodgingRequest

const client = (over: Partial<Client> = {}) =>
  ({
    id: 1, disasterResponseId: 7, firstName: 'Alex', lastName: 'Smith', status: 'CheckedIn', checkInDate: '2026-11-02', checkOutDate: null, roomNumber: '204',
    numberOfPeople: 3, numberOfPets: 0, initialLodgingRequestId: 'R-1', ...over,
  }) as Client

const inputs = (over: Partial<NcsInputs> = {}): NcsInputs => ({
  contracts: [contract()], requests: [request()], clients: [client()], hotels: [hotel], disasterResponses: [dr], asOf: '2026-11-06', ...over,
})

describe('buildNcsSiteSummary', () => {
  it('summarises a hotel: contracted rooms, who is in house on the report date, and the contract total', () => {
    const [row] = buildNcsSiteSummary(inputs())
    expect(row).toMatchObject({
      droNumber: '789-25', drFullName: '789-25 Winter Storm', hotelName: 'Seaside Inn',
      contractedRooms: 9, // 5 + 3 + 1
      roomsToday: 2, costToday: 220, clientsToday: 3, clientsToDate: 3, roomsToDate: 2,
    })
    // All 10 contracted nights, whatever the report date: (5x110 + 3x130 + 1x110) per night = 1050 -> 10,500
    expect(row.contractTotal).toBe(10500)
  })

  it('does not count a client who has checked out, is not yet checked in, or is on a contract not in effect', () => {
    const today = (c: Partial<Client>, k: Partial<Contract> = {}) => buildNcsSiteSummary(inputs({ clients: [client(c)], contracts: [contract(k)] }))[0]
    expect(today({ checkOutDate: '2026-11-04' }).roomsToday).toBe(0)
    expect(today({ status: 'CheckedOut' }).roomsToday).toBe(0)
    expect(today({ status: 'LockedOut' }).roomsToday).toBe(0)
    expect(today({ checkInDate: '2026-11-09' }).roomsToday).toBe(0)
    expect(today({ checkInDate: null }).roomsToday).toBe(0)
    expect(today({}, { startDate: '2026-11-08' }).roomsToday).toBe(0)
    // but they still count "to date" once assigned
    expect(today({ status: 'CheckedOut', checkOutDate: '2026-11-04' }).clientsToDate).toBe(3)
  })

  it('moves "today" with the report date', () => {
    expect(buildNcsSiteSummary(inputs({ asOf: '2026-11-01' }))[0]).toMatchObject({ roomsToday: 0, contractTotal: 10500 })
    expect(buildNcsSiteSummary(inputs({ asOf: '2026-12-31' }))[0]).toMatchObject({ roomsToday: 0 })
  })

  it('leaves out staff requests (no client) and cancelled or amendment-only requests', () => {
    const rows = buildNcsSiteSummary(
      inputs({
        requests: [request(), request({ id: 2, clientId: null }), request({ id: 3, status: 'Cancelled' }), request({ id: 4, actionType: 'Extension' })],
      }),
    )
    expect(rows[0].roomsToDate).toBe(2)
  })

  it('counts a client once even with two requests at the hotel', () => {
    const [row] = buildNcsSiteSummary(inputs({ requests: [request(), request({ id: 2, requestDate: '2026-11-03' })] }))
    expect(row.clientsToDate).toBe(3)
    expect(row.roomsToDate).toBe(4)
  })

  it('uses the latest non-voided version for contracted rooms', () => {
    const [row] = buildNcsSiteSummary(inputs({ contracts: [contract(), contract({ id: 11, version: 1, singleRoomCount: 2 }), contract({ id: 12, version: 2, status: 'Voided', singleRoomCount: 99 })] }))
    expect(row.contractedRooms).toBe(2 + 3 + 1)
  })
})

describe('buildNcsSites', () => {
  it('shows contracted, assigned and available rooms by room type with the hotel details', () => {
    const [row] = buildNcsSites(inputs({ requests: [request({ numberSingleRoomsAssigned: 2, numberDoubleRoomsAssigned: 1 }), request({ id: 2, clientId: null, numberSingleRoomsAssigned: 1 })] }))
    expect(row).toMatchObject({
      siteName: 'Seaside Inn', contractedSingle: 5, assignedSingle: 3, availableSingle: 2, contractedDouble: 3, assignedDouble: 1, availableDouble: 2, contractedAda: 1, assignedAda: 0, availableAda: 1,
      contactEmail: 'front@seaside.test', address1: '1 Beach Rd', city: 'Tampa', state: 'FL', zip: '33601', contactName: 'Pat', phone: '555-0100',
    })
  })

  it('goes negative when more rooms are assigned than contracted, and averages the nightly rate over contracts', () => {
    const [row] = buildNcsSites(inputs({ requests: [request({ numberSingleRoomsAssigned: 7 })], contracts: [contract(), contract({ id: 11, contractId: 2, singleRoomCount: 1, doubleRoomCount: 0, adaRoomCount: 0 })] }))
    expect(row.availableSingle).toBe(5 + 1 - 7 + 0)
    // contract 1: 5x110 + 3x130 + 1x110 = 1050; contract 2: 1x110 -> average 580
    expect(row.avgRatePerNight).toBe(580)
  })

  it('lists a hotel that has assignments but no contract left, and tolerates a missing hotel record', () => {
    const rows = buildNcsSites(inputs({ contracts: [], hotels: [] }))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ siteName: '', contractedSingle: 0, assignedSingle: 2, availableSingle: -2, avgRatePerNight: 0 })
  })
})

describe('buildNcsClients', () => {
  it('shows a client in house with the cost of the stay so far', () => {
    const [row] = buildNcsClients(inputs())
    expect(row).toMatchObject({
      fullName: 'Alex Smith', drFullName: '789-25 Winter Storm', totalPeople: 3, peopleCheckedIn: 3, status: 'Checked In', pets: 'No', siteName: 'Seaside Inn', roomType: 'Single', roomNumber: '204',
      petFeePerNight: 15, checkInDate: '2026-11-02', checkOutDate: '', occupiedRooms: 2, requestId: 'R-1', contractCount: 1, reservationEndDate: '2026-11-11',
      todayRoomCost: 220, totalCostToDate: 880, // 4 nights x 220
      overnightStays: 12, // 3 people x 4 nights
      roomNightsPaidFor: 20, // 2 rooms x 10 contract nights
    })
  })

  it('stops the stay at check-out and shows nothing occupied once out', () => {
    const [row] = buildNcsClients(inputs({ clients: [client({ status: 'CheckedOut', checkOutDate: '2026-11-04' })] }))
    expect(row).toMatchObject({ peopleCheckedIn: 0, occupiedRooms: 0, todayRoomCost: 0, totalCostToDate: 440, overnightStays: 6 })
  })

  it('shows a client with no check-in yet with zero cost, and a client with no request with blank stay details', () => {
    const [waiting] = buildNcsClients(inputs({ clients: [client({ status: 'Assigned', checkInDate: null })] }))
    expect(waiting).toMatchObject({ totalCostToDate: 0, overnightStays: 0, peopleCheckedIn: 0, siteName: 'Seaside Inn' })
    const [none] = buildNcsClients(inputs({ requests: [] }))
    expect(none).toMatchObject({ siteName: '', roomType: '', occupiedRooms: 0, totalCostToDate: 0, contractCount: 0, reservationEndDate: '', petFeePerNight: 0 })
  })

  it("uses the client's latest request with rooms (a move), names mixed room types and flags pets", () => {
    const [row] = buildNcsClients(
      inputs({
        clients: [client({ numberOfPets: 1 })],
        hotels: [hotel, { ...hotel, id: 4, name: 'Harbor Hotel' }],
        contracts: [contract(), contract({ id: 20, contractId: 2, hotelId: 4 })],
        requests: [request(), request({ id: 2, requestDate: '2026-11-04', hotelId: 4, contractId: 20, numberSingleRoomsAssigned: 1, numberDoubleRoomsAssigned: 1 })],
      }),
    )
    expect(row).toMatchObject({ siteName: 'Harbor Hotel', roomType: 'Single - Double', pets: 'Yes', contractCount: 2 })
  })

  it('moves with the report date', () => {
    expect(buildNcsClients(inputs({ asOf: '2026-11-03' }))[0]).toMatchObject({ totalCostToDate: 220, overnightStays: 3 })
  })
})

describe('filterByDisasterResponse', () => {
  it('keeps everything when none is selected, otherwise only the selected ones', () => {
    const rows = [{ disasterResponseId: 7 }, { disasterResponseId: 8 }]
    expect(filterByDisasterResponse(rows, new Set())).toHaveLength(2)
    expect(filterByDisasterResponse(rows, new Set([8]))).toEqual([{ disasterResponseId: 8 }])
  })
})
