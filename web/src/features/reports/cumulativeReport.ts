import type { Contract, DisasterResponse, Hotel } from '../../api/types'

/** One contract with all its versions rolled up, as in the "Rapid Response Reservation Cumulative" Power BI report. */
export interface CumulativeRow {
  /** The contract's own id (every version shares it). */
  contractId: number
  disasterResponseId: number
  droNumber: string
  /** "{DRO number} {name}", what the Power BI DRO slicer shows. */
  drFullName: string
  hotelId: number
  hotelName: string
  /** Start of the earliest version. */
  startDate: string
  /** End of the latest version. */
  endDate: string
  /** Rooms on the original (first) version, before any amendment. */
  originalSingleRooms: number
  originalDoubleRooms: number
  originalAdaRooms: number
  /** Rate, tax and fees from the latest version. */
  singleRoomRate: number
  doubleRoomRate: number
  adaRoomRate: number
  dailyTaxRate: number
  dailyPetFee: number
  dailyParkingFee: number
  /** Rooms taken off by amendments, added up across versions (increases are not counted here). */
  cancelledSingleRooms: number
  cancelledDoubleRooms: number
  cancelledAdaRooms: number
}

/**
 * Rolls each contract's versions into one row. Voided versions are left out; a contract with only voided versions
 * does not appear. A version's cancelled rooms are the rooms its previous version had that it no longer has.
 */
export function buildCumulativeRows(contracts: Contract[], disasterResponses: DisasterResponse[], hotels: Hotel[]): CumulativeRow[] {
  const drById = new Map(disasterResponses.map((dr) => [dr.id, dr]))
  const hotelById = new Map(hotels.map((h) => [h.id, h]))

  const byContract = new Map<number, Contract[]>()
  for (const c of contracts) {
    const list = byContract.get(c.contractId)
    if (list) list.push(c)
    else byContract.set(c.contractId, [c])
  }

  const rows: CumulativeRow[] = []
  for (const versions of byContract.values()) {
    const counted = versions.filter((v) => v.status !== 'Voided').sort((a, b) => a.version - b.version)
    if (counted.length === 0) continue
    const first = counted[0]
    const latest = counted[counted.length - 1]

    const cancelled = { single: 0, double: 0, ada: 0 }
    for (const c of counted) {
      const previous = c.version > 0 ? versions.find((v) => v.version === c.version - 1) : undefined
      if (!previous) continue
      cancelled.single += Math.max(0, previous.singleRoomCount - c.singleRoomCount)
      cancelled.double += Math.max(0, previous.doubleRoomCount - c.doubleRoomCount)
      cancelled.ada += Math.max(0, previous.adaRoomCount - c.adaRoomCount)
    }

    const dr = drById.get(latest.disasterResponseId)
    rows.push({
      contractId: latest.contractId,
      disasterResponseId: latest.disasterResponseId,
      droNumber: dr?.droNumber ?? '',
      drFullName: dr ? `${dr.droNumber} ${dr.name}` : '',
      hotelId: latest.hotelId,
      hotelName: latest.hotelName ?? hotelById.get(latest.hotelId)?.name ?? '',
      startDate: counted.reduce((min, v) => (v.startDate < min ? v.startDate : min), first.startDate),
      endDate: counted.reduce((max, v) => (v.endDate > max ? v.endDate : max), first.endDate),
      originalSingleRooms: first.singleRoomCount,
      originalDoubleRooms: first.doubleRoomCount,
      originalAdaRooms: first.adaRoomCount,
      singleRoomRate: latest.singleRoomRate,
      doubleRoomRate: latest.doubleRoomRate,
      adaRoomRate: latest.adaRoomRate,
      dailyTaxRate: latest.dailyTaxRate,
      dailyPetFee: latest.dailyPetFee,
      dailyParkingFee: latest.dailyParkingFee,
      cancelledSingleRooms: cancelled.single,
      cancelledDoubleRooms: cancelled.double,
      cancelledAdaRooms: cancelled.ada,
    })
  }
  return rows
}

/** The report's one slicer. An empty set means every disaster response. */
export function filterCumulativeRows(rows: CumulativeRow[], disasterResponseIds: Set<number>): CumulativeRow[] {
  return disasterResponseIds.size === 0 ? rows : rows.filter((r) => disasterResponseIds.has(r.disasterResponseId))
}
