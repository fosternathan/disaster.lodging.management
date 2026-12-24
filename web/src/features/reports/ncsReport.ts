import type { Client, Contract, DisasterResponse, Hotel, LodgingRequest } from '../../api/types'
import { CLIENT_STATUS_LABELS } from '../../api/labels'
import { contractTotals } from '../contracts/contractTotals'
import { buildAccrualRows, daysBetween } from './accrualReport'

/** Everything the three NCS Dashboard reports are built from. */
export interface NcsInputs {
  contracts: Contract[]
  requests: LodgingRequest[]
  clients: Client[]
  hotels: Hotel[]
  disasterResponses: DisasterResponse[]
  /** The Report Date: "today" for the in-house and to-date figures. ISO date. */
  asOf: string
}

const assignedRooms = (r: LodgingRequest) => r.numberSingleRoomsAssigned + r.numberDoubleRoomsAssigned + r.numberAdaRoomsAssigned + r.numberConferenceRoomsAssigned

/** Cancelled requests, and the extension / cancellation requests that only record a change, do not take rooms. */
export const countsTowardOccupancy = (r: LodgingRequest) => r.status !== 'Cancelled' && r.actionType !== 'Extension' && r.actionType !== 'Cancellation'

const roomTypeLabel = (r: LodgingRequest) => {
  const parts = [r.numberSingleRoomsAssigned > 0 && 'Single', r.numberDoubleRoomsAssigned > 0 && 'Double', r.numberAdaRoomsAssigned > 0 && 'ADA', r.numberConferenceRoomsAssigned > 0 && 'Conference'].filter(Boolean)
  return parts.length ? parts.join(' - ') : 'None'
}

/** The latest non-voided version of each contract, keyed by contract number. */
export function latestContracts(contracts: Contract[]) {
  const latest = new Map<number, Contract>()
  for (const c of contracts) {
    if (c.status === 'Voided') continue
    const current = latest.get(c.contractId)
    if (!current || c.version > current.version) latest.set(c.contractId, c)
  }
  return latest
}

/**
 * Contracted, assigned and available (contracted minus assigned) rooms by room type for one site. Pass the site's latest
 * contract versions and the requests that take rooms (see countsTowardOccupancy).
 */
export function siteRooms(contracts: Contract[], requests: LodgingRequest[]) {
  const sum = <T,>(items: T[], pick: (item: T) => number) => items.reduce((total, item) => total + pick(item), 0)
  const contractedSingle = sum(contracts, (c) => c.singleRoomCount)
  const contractedDouble = sum(contracts, (c) => c.doubleRoomCount)
  const contractedAda = sum(contracts, (c) => c.adaRoomCount)
  const assignedSingle = sum(requests, (r) => r.numberSingleRoomsAssigned)
  const assignedDouble = sum(requests, (r) => r.numberDoubleRoomsAssigned)
  const assignedAda = sum(requests, (r) => r.numberAdaRoomsAssigned)
  return {
    contractedSingle,
    assignedSingle,
    availableSingle: contractedSingle - assignedSingle,
    contractedDouble,
    assignedDouble,
    availableDouble: contractedDouble - assignedDouble,
    contractedAda,
    assignedAda,
    availableAda: contractedAda - assignedAda,
  }
}

/** Prepared once per report: lookups plus the per-request figures every page needs. */
function prepare({ contracts, requests, clients, asOf }: Pick<NcsInputs, 'contracts' | 'requests' | 'clients' | 'asOf'>) {
  const contractById = new Map(contracts.map((c) => [c.id, c]))
  const clientById = new Map(clients.map((c) => [c.id, c]))

  const latest = latestContracts(contracts)

  /** The cost of a request's assigned rooms for one night: rooms x (rate + tax), the same rule as the contract. */
  const perNight = (r: LodgingRequest) => {
    const c = r.contractId != null ? contractById.get(r.contractId) : undefined
    if (!c) return 0
    return contractTotals(
      { ...c, singleRoomCount: r.numberSingleRoomsAssigned, doubleRoomCount: r.numberDoubleRoomsAssigned, adaRoomCount: r.numberAdaRoomsAssigned, conferenceRoomCount: r.numberConferenceRoomsAssigned },
      1,
    ).dailyTotal
  }

  /** In house on the report date: checked in, not out or locked out, on a contract in effect that day. */
  const inHouse = (client: Client | undefined, contract: Contract | undefined) =>
    !!client && !!client.checkInDate && client.checkInDate <= asOf && (!client.checkOutDate || client.checkOutDate >= asOf) &&
    client.status !== 'CheckedOut' && client.status !== 'LockedOut' &&
    !!contract && contract.startDate <= asOf && contract.endDate >= asOf

  /** Client requests only (the Power BI report is filtered to client type "Client"): staff requests have no client. */
  const clientRequests = requests.filter((r) => r.clientId != null && countsTowardOccupancy(r))
  return { contractById, clientById, latest, perNight, inHouse, clientRequests }
}

const keyOf = (disasterResponseId: number, hotelId: number) => `${disasterResponseId}|${hotelId}`

function siteKeys(inputs: NcsInputs, extraRequests: LodgingRequest[]) {
  const keys = new Map<string, { disasterResponseId: number; hotelId: number }>()
  for (const c of inputs.contracts) if (c.status !== 'Voided') keys.set(keyOf(c.disasterResponseId, c.hotelId), { disasterResponseId: c.disasterResponseId, hotelId: c.hotelId })
  for (const r of extraRequests) if (r.hotelId != null) keys.set(keyOf(r.disasterResponseId, r.hotelId), { disasterResponseId: r.disasterResponseId, hotelId: r.hotelId })
  return keys
}

// ---- Page 1: NCS Site Summary -------------------------------------------------------------------------------

export interface NcsSiteSummaryRow {
  key: string
  disasterResponseId: number
  droNumber: string
  drFullName: string
  hotelId: number
  hotelName: string
  contractedRooms: number
  roomsToday: number
  costToday: number
  clientsToDate: number
  roomsToDate: number
  contractTotal: number
  clientsToday: number
}

/** One row per disaster response and hotel: what is contracted, what is in use on the report date, and what the contracts cost in total. */
export function buildNcsSiteSummary(inputs: NcsInputs): NcsSiteSummaryRow[] {
  const { contractById, clientById, latest, perNight, inHouse, clientRequests } = prepare(inputs)
  const drById = new Map(inputs.disasterResponses.map((d) => [d.id, d]))
  const hotelById = new Map(inputs.hotels.map((h) => [h.id, h]))
  const accrued = buildAccrualRows(inputs.contracts, inputs.disasterResponses, inputs.hotels, inputs.asOf)

  return [...siteKeys(inputs, clientRequests).values()].map(({ disasterResponseId, hotelId }) => {
    const dr = drById.get(disasterResponseId)
    const here = clientRequests.filter((r) => r.disasterResponseId === disasterResponseId && r.hotelId === hotelId)
    const contractedRooms = [...latest.values()]
      .filter((c) => c.disasterResponseId === disasterResponseId && c.hotelId === hotelId)
      .reduce((sum, c) => sum + c.singleRoomCount + c.doubleRoomCount + c.adaRoomCount + c.conferenceRoomCount, 0)

    let roomsToday = 0
    let costToday = 0
    const clientsToDateIds = new Set<number>()
    const clientsTodayIds = new Set<number>()
    for (const r of here) {
      const client = clientById.get(r.clientId!)
      if (assignedRooms(r) > 0) clientsToDateIds.add(r.clientId!)
      if (inHouse(client, r.contractId != null ? contractById.get(r.contractId) : undefined)) {
        roomsToday += assignedRooms(r)
        costToday += perNight(r)
        clientsTodayIds.add(r.clientId!)
      }
    }
    const people = (ids: Set<number>) => [...ids].reduce((sum, id) => sum + (clientById.get(id)?.numberOfPeople ?? 0), 0)

    return {
      key: keyOf(disasterResponseId, hotelId),
      disasterResponseId,
      droNumber: dr?.droNumber ?? '',
      drFullName: dr ? `${dr.droNumber} ${dr.name}` : '',
      hotelId,
      hotelName: hotelById.get(hotelId)?.name ?? '',
      contractedRooms,
      roomsToday,
      costToday,
      clientsToDate: people(clientsToDateIds),
      roomsToDate: here.reduce((sum, r) => sum + assignedRooms(r), 0),
      contractTotal: accrued.filter((a) => a.disasterResponseId === disasterResponseId && a.hotelId === hotelId).reduce((sum, a) => sum + a.lineCost, 0),
      clientsToday: people(clientsTodayIds),
    }
  })
}

// ---- Page 2: NCS Sites --------------------------------------------------------------------------------------

export interface NcsSiteRow {
  key: string
  disasterResponseId: number
  droNumber: string
  drFullName: string
  hotelId: number
  siteName: string
  contractedSingle: number
  assignedSingle: number
  availableSingle: number
  contractedDouble: number
  assignedDouble: number
  availableDouble: number
  contractedAda: number
  assignedAda: number
  availableAda: number
  /** Average, over the site's contracts, of the cost of one night of all the contracted rooms. */
  avgRatePerNight: number
  contactEmail: string
  address1: string
  address2: string
  contactName: string
  phone: string
  zip: string
  state: string
  city: string
}

/**
 * One row per disaster response and hotel with room availability: contracted rooms minus assigned rooms, by room type,
 * plus the hotel's contact details. Unlike the other pages, staff requests count here too, since they use rooms.
 */
export function buildNcsSites(inputs: NcsInputs): NcsSiteRow[] {
  const { latest } = prepare(inputs)
  const drById = new Map(inputs.disasterResponses.map((d) => [d.id, d]))
  const hotelById = new Map(inputs.hotels.map((h) => [h.id, h]))
  const counted = inputs.requests.filter(countsTowardOccupancy)

  return [...siteKeys(inputs, counted).values()].map(({ disasterResponseId, hotelId }) => {
    const dr = drById.get(disasterResponseId)
    const hotel = hotelById.get(hotelId)
    const contracts = [...latest.values()].filter((c) => c.disasterResponseId === disasterResponseId && c.hotelId === hotelId)
    const requests = counted.filter((r) => r.disasterResponseId === disasterResponseId && r.hotelId === hotelId)
    const sum = <T,>(items: T[], pick: (item: T) => number) => items.reduce((total, item) => total + pick(item), 0)
    return {
      key: keyOf(disasterResponseId, hotelId),
      disasterResponseId,
      droNumber: dr?.droNumber ?? '',
      drFullName: dr ? `${dr.droNumber} ${dr.name}` : '',
      hotelId,
      siteName: hotel?.name ?? '',
      ...siteRooms(contracts, requests),
      avgRatePerNight: contracts.length ? sum(contracts, (c) => contractTotals(c, 1).dailyTotal) / contracts.length : 0,
      contactEmail: hotel?.contactEmail ?? '',
      address1: hotel?.addressLine1 ?? '',
      address2: hotel?.addressLine2 ?? '',
      contactName: hotel?.contactName ?? '',
      phone: hotel?.contactPhone ?? '',
      zip: hotel?.zipCode ?? '',
      state: hotel?.stateCode ?? '',
      city: hotel?.city ?? '',
    }
  })
}

// ---- Page 3: NCS Client Information -------------------------------------------------------------------------

export interface NcsClientRow {
  clientId: number
  disasterResponseId: number
  fullName: string
  drFullName: string
  totalPeople: number
  peopleCheckedIn: number
  status: string
  pets: 'Yes' | 'No'
  siteName: string
  roomType: string
  roomNumber: string
  petFeePerNight: number
  checkInDate: string
  checkOutDate: string
  occupiedRooms: number
  totalCostToDate: number
  todayRoomCost: number
  requestId: string
  contractCount: number
  reservationEndDate: string
  overnightStays: number
  roomNightsPaidFor: number
}

/**
 * One row per client. The stay shown (site, room type, cost) is the client's latest request that has rooms assigned;
 * a client who moved between hotels shows the current one. Cost to date is the nightly cost of that request times
 * the nights from check-in to check-out (or to the report date while still in house).
 */
export function buildNcsClients(inputs: NcsInputs): NcsClientRow[] {
  const { contractById, latest: _latest, perNight, inHouse, clientRequests } = prepare(inputs)
  void _latest
  const drById = new Map(inputs.disasterResponses.map((d) => [d.id, d]))
  const hotelById = new Map(inputs.hotels.map((h) => [h.id, h]))

  return inputs.clients.map((client) => {
    const mine = clientRequests.filter((r) => r.clientId === client.id)
    const stays = mine
      .filter((r) => assignedRooms(r) > 0)
      .sort((a, b) => (b.requestDate === a.requestDate ? b.id - a.id : b.requestDate.localeCompare(a.requestDate)))
    const current = stays[0]
    const contract = current?.contractId != null ? contractById.get(current.contractId) : undefined
    const present = inHouse(client, contract)

    const stayEnd = client.checkOutDate && client.checkOutDate < inputs.asOf ? client.checkOutDate : inputs.asOf
    const nightsStayed = client.checkInDate ? Math.max(0, daysBetween(client.checkInDate, stayEnd)) : 0
    const nightly = current ? perNight(current) : 0
    const rooms = current ? assignedRooms(current) : 0
    const contractNights = contract ? Math.max(0, daysBetween(contract.startDate, contract.endDate)) : 0
    const dr = drById.get(client.disasterResponseId)

    return {
      clientId: client.id,
      disasterResponseId: client.disasterResponseId,
      fullName: `${client.firstName} ${client.lastName}`.trim(),
      drFullName: dr ? `${dr.droNumber} ${dr.name}` : '',
      totalPeople: client.numberOfPeople,
      peopleCheckedIn: present ? client.numberOfPeople : 0,
      status: CLIENT_STATUS_LABELS[client.status] ?? client.status,
      pets: client.numberOfPets > 0 ? 'Yes' : 'No',
      siteName: current?.hotelId != null ? (hotelById.get(current.hotelId)?.name ?? current.hotelName ?? '') : '',
      roomType: current ? roomTypeLabel(current) : '',
      roomNumber: client.roomNumber ?? '',
      petFeePerNight: contract?.dailyPetFee ?? 0,
      checkInDate: client.checkInDate ?? '',
      checkOutDate: client.checkOutDate ?? '',
      occupiedRooms: present ? rooms : 0,
      totalCostToDate: nightly * nightsStayed,
      todayRoomCost: present ? nightly : 0,
      requestId: client.initialLodgingRequestId ?? '',
      contractCount: new Set(mine.filter((r) => r.contractId != null).map((r) => contractById.get(r.contractId!)?.contractId ?? r.contractId)).size,
      reservationEndDate: contract?.endDate ?? '',
      overnightStays: client.numberOfPeople * nightsStayed,
      roomNightsPaidFor: rooms * contractNights,
    }
  })
}

/** The slicer all three pages share. An empty set means every disaster response. */
export function filterByDisasterResponse<T extends { disasterResponseId: number }>(rows: T[], ids: Set<number>): T[] {
  return ids.size === 0 ? rows : rows.filter((r) => ids.has(r.disasterResponseId))
}
