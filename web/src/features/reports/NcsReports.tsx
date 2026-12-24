import type { ColumnDef, FilterFn } from '@tanstack/react-table';
import { dateRangeFilter } from '../../components/columnFilters';
import type { Report } from '../../api/types';
import { NcsReportShell, formatCount, formatDate, formatMoney, useNcsData } from './NcsReportShell';
import {
  buildNcsClients,
  buildNcsSiteSummary,
  buildNcsSites,
  type NcsClientRow,
  type NcsSiteRow,
  type NcsSiteSummaryRow,
} from './ncsReport';

// Column widths are in pixels and chosen so each header (with its sort and filter icons) and its widest value fit.
function columnHelpers<T>() {
  const text = (id: string, header: string, size: number, get: (r: T) => string): ColumnDef<T> => ({ id, header, size, accessorFn: get, cell: ({ row }) => get(row.original) });
  const date = (id: string, header: string, size: number, get: (r: T) => string): ColumnDef<T> => ({
    id,
    header,
    size,
    accessorFn: get,
    filterFn: dateRangeFilter as FilterFn<T>,
    meta: { filterVariant: 'date' },
    cell: ({ row }) => formatDate(get(row.original)),
  });
  const numeric = (id: string, header: string, size: number, get: (r: T) => number, format: (v: number) => string = formatCount): ColumnDef<T> => ({
    id,
    header,
    size,
    accessorFn: get,
    filterFn: 'inNumberRange',
    meta: { filterVariant: 'number' },
    cell: ({ row }) => format(get(row.original)),
  });
  return { text, date, numeric };
}

// ---- NCS Site Summary ---------------------------------------------------------------------------------------

const summary = columnHelpers<NcsSiteSummaryRow>();
const SITE_SUMMARY_COLUMNS: ColumnDef<NcsSiteSummaryRow>[] = [
  summary.text('dr', 'DRO/NCS Site Name', 260, (r) => r.drFullName),
  summary.text('hotel', 'Name', 260, (r) => r.hotelName),
  summary.numeric('contracted', 'Contracted Rms', 200, (r) => r.contractedRooms),
  summary.numeric('roomsToday', '# Rooms: Today', 200, (r) => r.roomsToday),
  summary.numeric('costToday', 'Cost: Today', 170, (r) => r.costToday, formatMoney),
  summary.numeric('clientsToDate', '# Clients: To-Date', 220, (r) => r.clientsToDate),
  summary.numeric('roomsToDate', '# Rooms: To-Date', 210, (r) => r.roomsToDate),
  summary.numeric('contractTotal', 'Cost: Contract Total', 240, (r) => r.contractTotal, formatMoney),
  summary.numeric('clientsToday', '# Clients: Today', 210, (r) => r.clientsToday),
];

export function NcsSiteSummaryView({ report }: { report: Report }) {
  const data = useNcsData();
  return (
    <NcsReportShell
      report={report}
      data={data}
      build={buildNcsSiteSummary}
      columns={SITE_SUMMARY_COLUMNS}
      getRowId={(r) => r.key}
      initialSortColumn="dr"
      exportFileName="ncs-site-summary.csv"
      withDate
      note="One row per disaster response and hotel, for clients only. Voided contract versions and cancelled requests are not included."
      summary={(rows) => [
        { label: 'Contracted rooms', value: formatCount(rows.reduce((s, r) => s + r.contractedRooms, 0)) },
        { label: 'Rooms today', value: formatCount(rows.reduce((s, r) => s + r.roomsToday, 0)) },
        { label: 'Cost today', value: formatMoney(rows.reduce((s, r) => s + r.costToday, 0)) },
        { label: 'Cost: contract total', value: formatMoney(rows.reduce((s, r) => s + r.contractTotal, 0)) },
      ]}
    />
  );
}

// ---- NCS Sites ----------------------------------------------------------------------------------------------

const sites = columnHelpers<NcsSiteRow>();
const SITES_COLUMNS: ColumnDef<NcsSiteRow>[] = [
  sites.text('dr', 'DRO', 260, (r) => r.drFullName),
  sites.text('site', 'Site Name/DRO', 260, (r) => r.siteName),
  sites.numeric('contractedSingle', '# Contracted Single Rooms', 290, (r) => r.contractedSingle),
  sites.numeric('assignedSingle', '# Assigned Single Rooms', 270, (r) => r.assignedSingle),
  sites.numeric('availableSingle', '# Available Single Rooms', 270, (r) => r.availableSingle),
  sites.numeric('contractedDouble', '# Contracted Double Rooms', 290, (r) => r.contractedDouble),
  sites.numeric('assignedDouble', '# Assigned Double Rooms', 270, (r) => r.assignedDouble),
  sites.numeric('availableDouble', '# Available Double Rooms', 270, (r) => r.availableDouble),
  sites.numeric('contractedAda', '# Contract ADA Rooms', 260, (r) => r.contractedAda),
  sites.numeric('assignedAda', '# Assigned ADA Rooms', 250, (r) => r.assignedAda),
  sites.numeric('availableAda', '# Available ADA Rooms', 250, (r) => r.availableAda),
  sites.numeric('rate', 'Avg. Rate (Per Night)', 240, (r) => r.avgRatePerNight, formatMoney),
  sites.text('email', 'Contact Email', 280, (r) => r.contactEmail),
  sites.text('address1', 'Address 1', 280, (r) => r.address1),
  sites.text('address2', 'Address 2', 200, (r) => r.address2),
  sites.text('contact', 'Contact Name', 220, (r) => r.contactName),
  sites.text('phone', 'Phone Number', 200, (r) => r.phone),
  sites.text('zip', 'Zip', 120, (r) => r.zip),
  sites.text('state', 'State', 130, (r) => r.state),
  sites.text('city', 'City', 180, (r) => r.city),
];

export function NcsSitesView({ report }: { report: Report }) {
  const data = useNcsData();
  return (
    <NcsReportShell
      report={report}
      data={data}
      build={buildNcsSites}
      columns={SITES_COLUMNS}
      getRowId={(r) => r.key}
      initialSortColumn="site"
      exportFileName="ncs-sites.csv"
      note="Available = contracted minus assigned rooms, by room type, on each site's current contracts. Staff requests count as assigned here."
    />
  );
}

// ---- NCS Client Information ---------------------------------------------------------------------------------

const clientsHelper = columnHelpers<NcsClientRow>();
const CLIENT_COLUMNS: ColumnDef<NcsClientRow>[] = [
  clientsHelper.text('name', 'Head of Household/DRO', 250, (r) => r.fullName),
  clientsHelper.text('dr', 'DRO', 260, (r) => r.drFullName),
  clientsHelper.numeric('people', 'Total # People', 200, (r) => r.totalPeople),
  clientsHelper.numeric('checkedIn', 'Total People Checked In', 270, (r) => r.peopleCheckedIn),
  clientsHelper.text('status', 'Current Status', 200, (r) => r.status),
  clientsHelper.text('pets', 'Pets?', 130, (r) => r.pets),
  clientsHelper.text('site', 'NCS Site Name', 260, (r) => r.siteName),
  clientsHelper.text('roomType', 'Room Type', 200, (r) => r.roomType),
  clientsHelper.text('room', 'Room #', 140, (r) => r.roomNumber),
  clientsHelper.numeric('petFee', 'Pet Fee (Per Night)', 230, (r) => r.petFeePerNight, formatMoney),
  clientsHelper.date('checkIn', 'Check In Date', 200, (r) => r.checkInDate),
  clientsHelper.date('checkOut', 'Checked Out Date', 220, (r) => r.checkOutDate),
  clientsHelper.numeric('occupied', 'Occupied Room Count', 240, (r) => r.occupiedRooms),
  clientsHelper.numeric('totalCost', 'Total Cost To Date', 220, (r) => r.totalCostToDate, formatMoney),
  clientsHelper.numeric('todayCost', "Today's Occupied Room Cost", 290, (r) => r.todayRoomCost, formatMoney),
  clientsHelper.text('request', 'LMT Request #', 200, (r) => r.requestId),
  clientsHelper.numeric('contracts', 'LMT Contract #', 190, (r) => r.contractCount),
  clientsHelper.date('endDate', 'Reservation End Date', 240, (r) => r.reservationEndDate),
  clientsHelper.numeric('overnight', 'Overnight Stays (# people * # nights)', 380, (r) => r.overnightStays),
  clientsHelper.numeric('roomNights', 'Total # of Room Nights Paid For', 320, (r) => r.roomNightsPaidFor),
];

export function NcsClientInformationView({ report }: { report: Report }) {
  const data = useNcsData();
  return (
    <NcsReportShell
      report={report}
      data={data}
      build={buildNcsClients}
      columns={CLIENT_COLUMNS}
      getRowId={(r) => String(r.clientId)}
      initialSortColumn="name"
      exportFileName="ncs-client-information.csv"
      withDate
      note="One row per client. The site, room type and cost shown are for the client's latest request with rooms assigned."
      summary={(rows) => [
        { label: 'Clients', value: formatCount(rows.length) },
        { label: 'People checked in', value: formatCount(rows.reduce((s, r) => s + r.peopleCheckedIn, 0)) },
        { label: "Today's occupied room cost", value: formatMoney(rows.reduce((s, r) => s + r.todayRoomCost, 0)) },
        { label: 'Total cost to date', value: formatMoney(rows.reduce((s, r) => s + r.totalCostToDate, 0)) },
      ]}
    />
  );
}
