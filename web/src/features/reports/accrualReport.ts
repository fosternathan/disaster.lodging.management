import type { Contract, DisasterResponse, Hotel } from '../../api/types'
import { formatAddress } from '../../utils/address'
import { contractTotals } from '../contracts/contractTotals'

/** One Contract version, with the figures the Accrual Report shows. Money is the contract's rate plus tax, per night. */
export interface AccrualRow {
  id: number
  contractId: number
  version: number
  /** "{contractId}-{version}", e.g. "42-1". */
  fullName: string
  disasterResponseId: number
  droNumber: string
  drName: string
  /** "{DRO number} {name}", what the Power BI Disaster Response slicer shows. */
  drFullName: string
  hotelId: number
  hotelName: string
  hotelAddress: string
  reservationType: string
  /** "Yes" when the version has conference rooms (the Power BI Include Conference Rooms slicer). */
  hasConferenceRooms: 'Yes' | 'No'
  status: string
  startDate: string
  endDate: string
  /** The last end date across every version of the contract. */
  finalEndDate: string
  singleRoomCount: number
  doubleRoomCount: number
  adaRoomCount: number
  conferenceRoomCount: number
  singleRoomRate: number
  doubleRoomRate: number
  adaRoomRate: number
  conferenceRoomRate: number
  dailyTaxRate: number
  nights: number
  totalRooms: number
  perNightCost: number
  contractCost: number
  /** Cost of the nights that have already passed as of the report date. */
  costToDate: number
  roomNights: number
  roomNightsToDate: number
  /** Versus the previous version of the same contract; null for the original (version 0). */
  costChange: number | null
  singleRoomChange: number | null
  doubleRoomChange: number | null
  adaRoomChange: number | null
  conferenceRoomChange: number | null
  vcnNumbers: string
}

export interface AccrualTotals {
  contractCost: number
  costToDate: number
  roomNights: number
  roomNightsToDate: number
}

const DAY_MS = 86_400_000

/** Whole days from one ISO ("YYYY-MM-DD") date to another; negative when `to` is earlier. Uses UTC so daylight saving never skews it. */
export function daysBetween(from: string, to: string): number {
  const parse = (iso: string) => {
    const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((parse(to) - parse(from)) / DAY_MS)
}

/** Today as an ISO date in the viewer's own time zone. */
export function todayIso(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/**
 * Builds the Accrual Report rows, same rules as the Power BI report: every version is its own row covering its own
 * date range (so versions add up without double counting), nights = end - start (never negative), cost = per-night
 * cost x nights, and voided versions are left out. "To date" counts the nights from the start date up to `asOf` (any date, so past
 * dates give the historical position).
 */
export function buildAccrualRows(contracts: Contract[], disasterResponses: DisasterResponse[], hotels: Hotel[], asOf: string): AccrualRow[] {
  const drById = new Map(disasterResponses.map((dr) => [dr.id, dr]))
  const hotelById = new Map(hotels.map((h) => [h.id, h]))
  const nightsOf = (c: Contract) => Math.max(0, daysBetween(c.startDate, c.endDate))
  const roomsOf = (c: Contract) => c.singleRoomCount + c.doubleRoomCount + c.adaRoomCount + c.conferenceRoomCount

  const byContract = new Map<number, Contract[]>()
  for (const c of contracts) {
    const list = byContract.get(c.contractId)
    if (list) list.push(c)
    else byContract.set(c.contractId, [c])
  }
  const costOf = (c: Contract) => contractTotals(c, nightsOf(c)).grandTotal

  const rows: AccrualRow[] = []
  for (const versions of byContract.values()) {
    const finalEndDate = versions.reduce((latest, v) => (v.endDate > latest ? v.endDate : latest), versions[0].endDate)
    for (const c of versions) {
      if (c.status === 'Voided') continue
      const previous = c.version > 0 ? versions.find((v) => v.version === c.version - 1) : undefined
      const change = (current: number, before: number | undefined) => (c.version > 0 && previous ? current - (before ?? 0) : null)
      const nights = nightsOf(c)
      const totals = contractTotals(c, nights)
      const nightsElapsed = c.startDate <= asOf ? Math.min(nights, Math.max(0, daysBetween(c.startDate, asOf))) : 0
      const totalRooms = roomsOf(c)
      const dr = drById.get(c.disasterResponseId)
      rows.push({
        id: c.id,
        contractId: c.contractId,
        version: c.version,
        fullName: `${c.contractId}-${c.version}`,
        disasterResponseId: c.disasterResponseId,
        droNumber: dr?.droNumber ?? '',
        drName: dr?.name ?? '',
        drFullName: dr ? `${dr.droNumber} ${dr.name}` : '',
        hotelId: c.hotelId,
        hotelName: c.hotelName ?? hotelById.get(c.hotelId)?.name ?? '',
        hotelAddress: formatAddress(hotelById.get(c.hotelId)),
        reservationType: c.reservationType,
        hasConferenceRooms: c.conferenceRoomCount > 0 ? 'Yes' : 'No',
        status: c.status,
        startDate: c.startDate,
        endDate: c.endDate,
        finalEndDate,
        singleRoomCount: c.singleRoomCount,
        doubleRoomCount: c.doubleRoomCount,
        adaRoomCount: c.adaRoomCount,
        conferenceRoomCount: c.conferenceRoomCount,
        singleRoomRate: c.singleRoomRate,
        doubleRoomRate: c.doubleRoomRate,
        adaRoomRate: c.adaRoomRate,
        conferenceRoomRate: c.conferenceRoomRate,
        dailyTaxRate: c.dailyTaxRate,
        nights,
        totalRooms,
        perNightCost: totals.dailyTotal,
        contractCost: totals.grandTotal,
        costToDate: totals.dailyTotal * nightsElapsed,
        roomNights: totalRooms * nights,
        roomNightsToDate: totalRooms * nightsElapsed,
        costChange: previous && c.version > 0 ? totals.grandTotal - costOf(previous) : null,
        singleRoomChange: change(c.singleRoomCount, previous?.singleRoomCount),
        doubleRoomChange: change(c.doubleRoomCount, previous?.doubleRoomCount),
        adaRoomChange: change(c.adaRoomCount, previous?.adaRoomCount),
        conferenceRoomChange: change(c.conferenceRoomCount, previous?.conferenceRoomCount),
        vcnNumbers: [...new Set(versions.flatMap((v) => v.staffRequestNumbers ?? []))].join(', '),
      })
    }
  }
  return rows
}

export function sumAccrual(rows: AccrualRow[]): AccrualTotals {
  return rows.reduce<AccrualTotals>(
    (sum, r) => ({
      contractCost: sum.contractCost + r.contractCost,
      costToDate: sum.costToDate + r.costToDate,
      roomNights: sum.roomNights + r.roomNights,
      roomNightsToDate: sum.roomNightsToDate + r.roomNightsToDate,
    }),
    { contractCost: 0, costToDate: 0, roomNights: 0, roomNightsToDate: 0 },
  )
}

/** The three slicers of the Power BI report. An empty set means "no restriction" (everything selected). */
export interface AccrualFilters {
  disasterResponseIds: Set<number>
  reservationTypes: Set<string>
  hasConferenceRooms: Set<'Yes' | 'No'>
}

export const NO_ACCRUAL_FILTERS: AccrualFilters = { disasterResponseIds: new Set(), reservationTypes: new Set(), hasConferenceRooms: new Set() }

export function filterAccrualRows(rows: AccrualRow[], filters: AccrualFilters): AccrualRow[] {
  return rows.filter(
    (r) =>
      (filters.disasterResponseIds.size === 0 || filters.disasterResponseIds.has(r.disasterResponseId)) &&
      (filters.reservationTypes.size === 0 || filters.reservationTypes.has(r.reservationType)) &&
      (filters.hasConferenceRooms.size === 0 || filters.hasConferenceRooms.has(r.hasConferenceRooms)),
  )
}
