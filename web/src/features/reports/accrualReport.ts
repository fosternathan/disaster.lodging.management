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
  /** What this version adds to the contract: the original booking in full, then each change. See buildAccrualRows. */
  lineCost: number
  lineRoomNights: number
  /** Running total of lineCost over the contract's versions up to this one. */
  contractCost: number
  /** Cost of the nights that have already passed as of the report date. */
  costToDate: number
  /** Running total of lineRoomNights, shown as "Total Night Exposure". */
  roomNights: number
  roomNightsToDate: number
  /** Running change in contract cost since the first version; null on the first version. */
  costChange: number | null
  /** Room counts versus the previous version; null for the original (version 0). */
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
 * Builds the Accrual Report rows, same rules as the Power BI report. Voided versions are left out. Every version is a row,
 * and is charged what it adds to the contract over the nights to the contract's final end date: the original booking in
 * full, later versions the change from the version before (negative when rooms are cancelled). A version that only extends
 * the stay earlier is charged its own nights. Contract cost, night exposure and change are running totals of those lines.
 * "To date" counts a version's nights from its start up to `asOf` (any date, so past dates give the historical position),
 * stopping where the next version starts, or at its own end date when it is the last one.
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
  const perNightOf = (c: Contract) => contractTotals(c, 1).dailyTotal

  const rows: AccrualRow[] = []
  for (const versions of byContract.values()) {
    const finalEndDate = versions.reduce((latest, v) => (v.endDate > latest ? v.endDate : latest), versions[0].endDate)
    const counted = versions.filter((v) => v.status !== 'Voided').sort((a, b) => a.version - b.version)
    const countedEndDate = counted.reduce((latest, v) => (v.endDate > latest ? v.endDate : latest), '')
    let firstStartDate = ''
    let contractCost = 0
    let exposure = 0
    let costChange = 0
    for (const [index, c] of counted.entries()) {
      const previous = c.version > 0 ? versions.find((v) => v.version === c.version - 1) : undefined
      const change = (current: number, before: number | undefined) => (c.version > 0 && previous ? current - (before ?? 0) : null)
      const nights = nightsOf(c)
      const perNightCost = perNightOf(c)
      const totalRooms = roomsOf(c)

      const before = counted[index - 1]
      let lineCost: number
      let lineRoomNights: number
      const exposureNights = Math.max(0, daysBetween(c.startDate, countedEndDate))
      if (!before) {
        lineCost = perNightCost * exposureNights
        lineRoomNights = totalRooms * exposureNights
      } else if (c.endDate <= firstStartDate && c.endDate > c.startDate) {
        lineCost = perNightCost * nights
        lineRoomNights = totalRooms * nights
      } else {
        lineCost = (perNightCost - perNightOf(before)) * exposureNights
        lineRoomNights = (totalRooms - roomsOf(before)) * exposureNights
      }
      contractCost += lineCost
      exposure += lineRoomNights
      if (before) costChange += lineCost
      if (!firstStartDate || c.startDate < firstStartDate) firstStartDate = c.startDate

      const nextStartDate = counted
        .slice(index + 1)
        .filter((v) => v.startDate >= c.startDate)
        .reduce((earliest, v) => (!earliest || v.startDate < earliest ? v.startDate : earliest), '')
      const stopDate = nextStartDate || c.endDate
      const nightsElapsed = c.startDate <= asOf ? Math.max(0, daysBetween(c.startDate, asOf < stopDate ? asOf : stopDate)) : 0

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
        perNightCost,
        lineCost,
        lineRoomNights,
        contractCost,
        costToDate: perNightCost * nightsElapsed,
        roomNights: exposure,
        roomNightsToDate: totalRooms * nightsElapsed,
        costChange: before ? costChange : null,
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

/** Totals add each version's own line, so the contract cost is the sum of every contract's last running total. */
export function sumAccrual(rows: AccrualRow[]): AccrualTotals {
  return rows.reduce<AccrualTotals>(
    (sum, r) => ({
      contractCost: sum.contractCost + r.lineCost,
      costToDate: sum.costToDate + r.costToDate,
      roomNights: sum.roomNights + r.lineRoomNights,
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
