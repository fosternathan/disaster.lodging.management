import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Body1, Button, Caption1, MessageBar, MessageBarBody, Spinner, Subtitle2, makeStyles } from '@fluentui/react-components';
import { ArrowSyncRegular, DataBarVerticalRegular } from '@fluentui/react-icons';
import type { ColumnDef, FilterFn } from '@tanstack/react-table';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { dateRangeFilter } from '../../components/columnFilters';
import type { Report } from '../../api/types';
import { useContracts } from '../contracts/contracts.api';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useDrSelection, DrSelectionStatus } from '../disaster-responses/useDrSelection';
import { useHotels } from '../hotels/hotels.api';
import { ReportIcon } from './ReportIcon';
import { MultiFilter } from './MultiFilter';
import { buildCumulativeRows, filterCumulativeRows, type CumulativeRow } from './cumulativeReport';

const useStyles = makeStyles({
  controls: { display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px', marginBottom: '8px' },
  note: { marginBottom: '16px', display: 'block' },
});

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const count = new Intl.NumberFormat('en-US');
const formatDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${m}/${d}/${y}` : iso;
};

// Column widths are in pixels and chosen so each header (with its sort and filter icons) and its widest value fit.
const text = (id: string, header: string, size: number, get: (r: CumulativeRow) => string): ColumnDef<CumulativeRow> => ({ id, header, size, accessorFn: get, cell: ({ row }) => get(row.original) });
const date = (id: string, header: string, size: number, get: (r: CumulativeRow) => string): ColumnDef<CumulativeRow> => ({
  id,
  header,
  size,
  accessorFn: get,
  filterFn: dateRangeFilter as FilterFn<CumulativeRow>,
  meta: { filterVariant: 'date' },
  cell: ({ row }) => formatDate(get(row.original)),
});
const numeric = (id: string, header: string, size: number, get: (r: CumulativeRow) => number, format: (v: number) => string): ColumnDef<CumulativeRow> => ({
  id,
  header,
  size,
  accessorFn: get,
  filterFn: 'inNumberRange',
  meta: { filterVariant: 'number' },
  cell: ({ row }) => format(get(row.original)),
});

/** Same columns, names and order as the Power BI "Rapid Response Reservation Cumulative" table, plus the contract number. */
const COLUMNS: ColumnDef<CumulativeRow>[] = [
  text('dro', 'DRO', 170, (r) => r.droNumber),
  text('contract', 'System Contract #', 200, (r) => String(r.contractId)),
  text('hotelName', 'Hotel Name', 260, (r) => r.hotelName),
  numeric('hotelId', 'Hotel Id', 150, (r) => r.hotelId, String),
  date('startDate', 'StartDate', 170, (r) => r.startDate),
  date('endDate', 'EndDate', 170, (r) => r.endDate),
  numeric('single', 'Single Rooms', 180, (r) => r.originalSingleRooms, (v) => count.format(v)),
  numeric('double', 'Double Rooms', 180, (r) => r.originalDoubleRooms, (v) => count.format(v)),
  numeric('ada', 'ADA Rooms', 160, (r) => r.originalAdaRooms, (v) => count.format(v)),
  numeric('singleRate', 'Single Rooms Rate', 220, (r) => r.singleRoomRate, (v) => money.format(v)),
  numeric('adaRate', 'ADA Rooms Rate', 200, (r) => r.adaRoomRate, (v) => money.format(v)),
  numeric('doubleRate', 'Double Rooms Rate', 220, (r) => r.doubleRoomRate, (v) => money.format(v)),
  numeric('tax', 'DailyTaxRate', 170, (r) => r.dailyTaxRate, (v) => money.format(v)),
  numeric('pet', 'DailyPetFee', 160, (r) => r.dailyPetFee, (v) => money.format(v)),
  numeric('parking', 'DailyParkingFee', 190, (r) => r.dailyParkingFee, (v) => money.format(v)),
  numeric('singleCancelled', 'Single Rooms Cancelled', 260, (r) => r.cancelledSingleRooms, (v) => count.format(v)),
  numeric('doubleCancelled', 'Double Rooms Cancelled', 260, (r) => r.cancelledDoubleRooms, (v) => count.format(v)),
  numeric('adaCancelled', 'ADA Rooms Cancelled', 240, (r) => r.cancelledAdaRooms, (v) => count.format(v)),
];

/**
 * The "Rapid Response Reservation Cumulative" report as a screen of the app: one row per contract with its versions
 * rolled up (original rooms, latest rates and fees, rooms cancelled by amendments), and the report's DRO slicer. It is
 * built from the app's own contracts (re-read when the page opens, on Refresh and every 30 seconds), so it never waits
 * for a Power BI dataset refresh. Like the Power BI report it is not tied to a date.
 */
export function CumulativeReportView({ report }: { report: Report }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const contracts = useContracts();
  const disasterResponses = useDisasterResponses();
  const hotels = useHotels();
  const drSelection = useDrSelection(disasterResponses.data);
  const droIds = drSelection.picked;

  const allRows = useMemo(
    () => (contracts.data && disasterResponses.data ? buildCumulativeRows(contracts.data, disasterResponses.data, hotels.data ?? []) : []),
    [contracts.data, disasterResponses.data, hotels.data],
  );
  const rows = useMemo(() => filterCumulativeRows(allRows, droIds), [allRows, droIds]);

  const isLoading = contracts.isLoading || disasterResponses.isLoading;
  const isError = contracts.isError || disasterResponses.isError;
  const refresh = () => {
    void contracts.refetch();
    void disasterResponses.refetch();
    void hotels.refetch();
  };
  const updated = contracts.dataUpdatedAt ? new Date(contracts.dataUpdatedAt).toLocaleTimeString() : null;
  const showPowerBi = !!report.embedUrl && report.showPowerBiButton !== false;

  return (
    <div>
      <PageHeader
        title={report.displayName}
        icon={<ReportIcon name={report.icon} />}
        actions={
          showPowerBi ? (
            <Button icon={<DataBarVerticalRegular />} onClick={() => navigate(`/reports/${report.id}/powerbi`, { state: { fromLabel: report.displayName } })}>
              Power BI
            </Button>
          ) : undefined
        }
      />
      <div className={styles.controls}>
        <MultiFilter
          label="DRO"
          width={300}
          options={(disasterResponses.data ?? []).map((d) => ({ value: String(d.id), label: `${d.droNumber} ${d.name}` }))}
          selected={new Set([...droIds].map(String))}
          onChange={(next) => drSelection.setSelected(new Set([...next].map(Number)))}
        />
        <DrSelectionStatus selection={drSelection} withReset={false} />
        <Button icon={<ArrowSyncRegular />} onClick={refresh} disabled={contracts.isFetching}>
          Refresh
        </Button>
        <Button appearance="subtle" onClick={drSelection.reset}>
          Reset
        </Button>
      </div>
      <Caption1 className={styles.note}>
        One row per contract, all versions combined{updated ? `; data read at ${updated}` : ''}. Voided contract versions are not included.
      </Caption1>

      {isLoading && <Spinner label="Loading report data..." />}
      {isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>Couldn't load the report data. Is the API running?</MessageBarBody>
        </MessageBar>
      )}

      {!isLoading && !isError &&
        (rows.length === 0 ? (
          <Body1>
            <Subtitle2>No contracts to report.</Subtitle2> {allRows.length === 0 ? 'Add a contract to see it here.' : 'No contracts match the filter.'}
          </Body1>
        ) : (
          <DataTable
            columns={COLUMNS}
            data={rows}
            getRowId={(row) => String(row.contractId)}
            initialSorting={[{ id: 'hotelName', desc: false }]}
            gridId="report-cumulative" exportFileName="rapid-response-reservation-cumulative.csv"
            fitToColumnSizes
          />
        ))}
    </div>
  );
}
