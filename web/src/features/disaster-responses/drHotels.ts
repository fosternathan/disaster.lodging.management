import type { ColumnDef } from '@tanstack/react-table';
import type { DataTableColumnMeta } from '../../components/DataTable';
import type { Client, Contract, Hotel, LodgingRequest } from '../../api/types';
import { countsTowardOccupancy, latestContracts, siteRooms } from '../reports/ncsReport';

export interface AvailableRooms {
  availableSingle: number;
  availableDouble: number;
  availableAda: number;
}

export interface DrHotelRow extends AvailableRooms {
  hotelId: number;
  name: string;
  city: string;
  state: string;
}

/** The Available Single / Double / ADA Rooms columns of a hotel grid, each headed on two lines. */
export function availableRoomColumns<T>(rooms: (row: T) => AvailableRooms | undefined): ColumnDef<T>[] {
  const column = (id: keyof AvailableRooms, type: string): ColumnDef<T> => {
    const meta: DataTableColumnMeta = { headerLines: [`Available ${type}`, 'Rooms'] };
    return { id, accessorFn: (row) => rooms(row)?.[id], header: `Available ${type} Rooms`, meta: meta as ColumnDef<T>['meta'], size: 175, enableColumnFilter: false };
  };
  return [column('availableSingle', 'Single'), column('availableDouble', 'Double'), column('availableAda', 'ADA')];
}

/** Today as yyyy-mm-dd in the user's own time zone. */
export const today = () => new Date().toLocaleDateString('en-CA');

/**
 * One row per hotel under contract for a Disaster Response, with the rooms available on `asOf`. Rooms on a contract that
 * ended before then are no longer on offer, and a client's rooms are free again once their check-out date has passed.
 * Pass that Disaster Response's contracts and lodging requests.
 */
export function buildDrHotelRows(
  contracts: Contract[], requests: LodgingRequest[], hotels: Hotel[], clients: Client[], asOf: string,
): DrHotelRow[] {
  const current = [...latestContracts(contracts).values()];
  const hasEnded = (c: Contract) => !!c.endDate && c.endDate.slice(0, 10) < asOf;
  const endedNumbers = new Set(current.filter(hasEnded).map((c) => c.contractId));
  const contractNumber = new Map(contracts.map((c) => [c.id, c.contractId]));
  const checkOut = new Map(clients.map((c) => [c.id, c.checkOutDate?.slice(0, 10)]));
  const hasCheckedOut = (r: LodgingRequest) => {
    const date = r.clientId != null ? checkOut.get(r.clientId) : undefined;
    return !!date && date < asOf;
  };
  // An ended contract's rooms are not counted, so neither are the rooms assigned on it.
  const onEndedContract = (r: LodgingRequest) => r.contractId != null && endedNumbers.has(contractNumber.get(r.contractId)!);
  const counted = requests.filter((r) => countsTowardOccupancy(r) && !hasCheckedOut(r) && !onEndedContract(r));
  const hotelById = new Map(hotels.map((h) => [h.id, h]));

  return [...new Set(current.map((c) => c.hotelId))].map((hotelId) => {
    const hotel = hotelById.get(hotelId);
    const mine = current.filter((c) => c.hotelId === hotelId);
    const rooms = siteRooms(mine.filter((c) => !hasEnded(c)), counted.filter((r) => r.hotelId === hotelId));
    return {
      hotelId,
      name: hotel?.name ?? mine[0].hotelName ?? '',
      city: hotel?.city ?? '',
      state: hotel?.stateCode ?? '',
      availableSingle: rooms.availableSingle,
      availableDouble: rooms.availableDouble,
      availableAda: rooms.availableAda,
    };
  });
}
