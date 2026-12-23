import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Body1, Button, Caption1, Card, Field, Input, MessageBar, MessageBarBody, Spinner, Subtitle2, Title3, makeStyles } from '@fluentui/react-components';
import { ArrowSyncRegular, DataBarVerticalRegular } from '@fluentui/react-icons';
import type { ColumnDef, FilterFn } from '@tanstack/react-table';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { dateRangeFilter } from '../../components/columnFilters';
import { RESERVATION_TYPE_LABELS } from '../../api/labels';
import type { Report } from '../../api/types';
import { useLookupCategory } from '../lookups/lookups.api';
import { useContracts } from '../contracts/contracts.api';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useDrSelection, DrSelectionStatus } from '../disaster-responses/useDrSelection';
import { useHotels } from '../hotels/hotels.api';
import { ReportIcon } from './ReportIcon';
import { MultiFilter } from './MultiFilter';
import { NO_ACCRUAL_FILTERS, buildAccrualRows, filterAccrualRows, sumAccrual, todayIso, type AccrualFilters, type AccrualRow } from './accrualReport';

const useStyles = makeStyles({
  summary: { display: 'flex', flexWrap: 'wrap', gap: '16px', marginBottom: '16px' },
  card: { flex: '1 1 200px', maxWidth: '280px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '4px' },
  controls: { display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px', marginBottom: '8px' },
  note: { marginBottom: '16px', display: 'block' },
});

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const count = new Intl.NumberFormat('en-US');
const formatMoney = (value: number | null) => (value == null ? '' : money.format(value));
const formatCount = (value: number | null) => (value == null ? '' : count.format(value));
const formatSigned = (value: number | null) => (value == null ? '' : value > 0 ? `+${count.format(value)}` : count.format(value));
const formatDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${m}/${d}/${y}` : iso;
};

// Column widths are in pixels and chosen so each header (with its sort and filter icons) and its widest value fit.
// The grid is as wide as its columns add up to, and scrolls sideways when that is wider than the screen.
const text = (id: string, header: string, size: number, get: (r: AccrualRow) => string): ColumnDef<AccrualRow> => ({ id, header, size, accessorFn: get, cell: ({ row }) => get(row.original) });
const date = (id: string, header: string, size: number, get: (r: AccrualRow) => string): ColumnDef<AccrualRow> => ({
  id,
  header,
  size,
  accessorFn: get,
  filterFn: dateRangeFilter as FilterFn<AccrualRow>,
  meta: { filterVariant: 'date' },
  cell: ({ row }) => formatDate(get(row.original)),
});
const numeric = (id: string, header: string, size: number, get: (r: AccrualRow) => number | null, format: (v: number | null) => string): ColumnDef<AccrualRow> => ({
  id,
  header,
  size,
  accessorFn: get,
  filterFn: 'inNumberRange',
  meta: { filterVariant: 'number' },
  sortUndefined: 'last',
  cell: ({ row }) => format(get(row.original)),
});

/** Same columns, names and order as the Power BI Accrual Report table. */
const COLUMNS: ColumnDef<AccrualRow>[] = [
  text('dr', 'DR', 170, (r) => r.droNumber),
  text('contract', 'System Contract #', 200, (r) => r.fullName),
  text('vcn', 'VCN Number', 200, (r) => r.vcnNumbers),
  numeric('hotelId', 'Hotel Number', 170, (r) => r.hotelId, (v) => (v == null ? '' : String(v))),
  text('hotelName', 'Hotel Name', 260, (r) => r.hotelName),
  text('hotelAddress', 'Hotel Address', 520, (r) => r.hotelAddress),
  numeric('singleRate', 'Single Rate', 160, (r) => r.singleRoomRate, formatMoney),
  numeric('doubleRate', 'Double Rate', 160, (r) => r.doubleRoomRate, formatMoney),
  numeric('adaRate', 'ADA Rate', 150, (r) => r.adaRoomRate, formatMoney),
  numeric('conferenceRate', 'Conf. Rate', 160, (r) => r.conferenceRoomRate, formatMoney),
  numeric('tax', 'Tax', 130, (r) => r.dailyTaxRate, formatMoney),
  date('startDate', 'Contract Start Date', 240, (r) => r.startDate),
  date('endDate', 'Contract End Date', 240, (r) => r.endDate),
  date('finalEndDate', 'Final End Date', 200, (r) => r.finalEndDate),
  numeric('single', '# Single Rooms', 190, (r) => r.singleRoomCount, formatCount),
  numeric('singleChange', 'Single Chg', 160, (r) => r.singleRoomChange, formatSigned),
  numeric('double', '# Double Rooms', 190, (r) => r.doubleRoomCount, formatCount),
  numeric('doubleChange', 'Double Chg', 170, (r) => r.doubleRoomChange, formatSigned),
  numeric('ada', '# ADA Rooms', 170, (r) => r.adaRoomCount, formatCount),
  numeric('adaChange', 'ADA Chg', 150, (r) => r.adaRoomChange, formatSigned),
  numeric('conference', '# Conf. Rooms', 180, (r) => r.conferenceRoomCount, formatCount),
  numeric('conferenceChange', 'Conf. Chg', 160, (r) => r.conferenceRoomChange, formatSigned),
  numeric('roomNightsToDate', 'Room Nights To Date', 250, (r) => r.roomNightsToDate, formatCount),
  numeric('costToDate', 'Cost To Date', 200, (r) => r.costToDate, formatMoney),
  numeric('roomNights', 'Total Night Exposure', 250, (r) => r.roomNights, formatCount),
  numeric('cost', 'Contract Cost', 200, (r) => r.contractCost, formatMoney),
  numeric('costChange', 'Change', 170, (r) => r.costChange, formatMoney),
];

/**
 * The Accrual Report as a screen of the app, with the same table and slicers as the Power BI report (Disaster Response,
 * Reservation Type, Include Conference Rooms) and a Report Date. It is built from the app's own contracts (re-read when
 * the page opens, on Refresh and every 30 seconds), so it never waits for a Power BI dataset refresh. Setting the Report
 * Date to a past date shows what had accrued by then, using today's contract terms.
 */
export function AccrualReportView({ report }: { report: Report }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const contracts = useContracts();
  const disasterResponses = useDisasterResponses();
  const reservationTypes = useLookupCategory('ReservationType', RESERVATION_TYPE_LABELS);
  const hotels = useHotels();
  const [reportDate, setReportDate] = useState(() => todayIso());
  const [otherFilters, setFilters] = useState<AccrualFilters>(NO_ACCRUAL_FILTERS);
  const drSelection = useDrSelection(disasterResponses.data);
  const filters = useMemo(() => ({ ...otherFilters, disasterResponseIds: drSelection.picked }), [otherFilters, drSelection.picked]);

  const asOf = reportDate || todayIso();
  const allRows = useMemo(
    () => (contracts.data && disasterResponses.data ? buildAccrualRows(contracts.data, disasterResponses.data, hotels.data ?? [], asOf) : []),
    [contracts.data, disasterResponses.data, hotels.data, asOf],
  );
  const rows = useMemo(() => filterAccrualRows(allRows, filters), [allRows, filters]);
  const totals = useMemo(() => sumAccrual(rows), [rows]);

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
        <Field label="Report Date">
          <Input type="date" aria-label="Report Date" value={reportDate} max="9999-12-31" onChange={(_, d) => setReportDate(d.value)} />
        </Field>
        <MultiFilter
          label="DRO"
          width={300}
          options={(disasterResponses.data ?? []).map((d) => ({ value: String(d.id), label: `${d.droNumber} ${d.name}` }))}
          selected={new Set([...filters.disasterResponseIds].map(String))}
          onChange={(next) => drSelection.setSelected(new Set([...next].map(Number)))}
        />
        <DrSelectionStatus selection={drSelection} withReset={false} />
        <MultiFilter
          label="Report Type"
          width={200}
          options={reservationTypes.optionsFor().map((o) => ({ value: o.code, label: o.name }))}
          selected={filters.reservationTypes}
          onChange={(next) => setFilters({ ...filters, reservationTypes: next })}
        />
        <MultiFilter
          label="Include Conference Rooms"
          width={200}
          options={[{ value: 'Yes', label: 'Yes' }, { value: 'No', label: 'No' }]}
          selected={filters.hasConferenceRooms}
          onChange={(next) => setFilters({ ...filters, hasConferenceRooms: next as AccrualFilters['hasConferenceRooms'] })}
        />
        <Button icon={<ArrowSyncRegular />} onClick={refresh} disabled={contracts.isFetching}>
          Refresh
        </Button>
        <Button appearance="subtle" onClick={() => { setFilters(NO_ACCRUAL_FILTERS); drSelection.reset(); setReportDate(todayIso()); }}>
          Reset
        </Button>
      </div>
      <Caption1 className={styles.note}>
        Costs to date are as of {formatDate(asOf)}{updated ? `; data read at ${updated}` : ''}. Voided contract versions are not included.
      </Caption1>

      {isLoading && <Spinner label="Loading accrual data..." />}
      {isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>Couldn't load the accrual data. Is the API running?</MessageBarBody>
        </MessageBar>
      )}

      {!isLoading && !isError && (
        <>
          <div className={styles.summary}>
            <Card className={styles.card}>
              <Caption1>Contract cost</Caption1>
              <Title3>{money.format(totals.contractCost)}</Title3>
            </Card>
            <Card className={styles.card}>
              <Caption1>Cost to date</Caption1>
              <Title3>{money.format(totals.costToDate)}</Title3>
            </Card>
            <Card className={styles.card}>
              <Caption1>Remaining</Caption1>
              <Title3>{money.format(totals.contractCost - totals.costToDate)}</Title3>
            </Card>
            <Card className={styles.card}>
              <Caption1>Room nights (to date / total)</Caption1>
              <Title3>
                {count.format(totals.roomNightsToDate)} / {count.format(totals.roomNights)}
              </Title3>
            </Card>
          </div>
          {rows.length === 0 ? (
            <Body1>
              <Subtitle2>No contracts to report.</Subtitle2> {allRows.length === 0 ? 'Add a contract to see its accrual here.' : 'No contracts match the filters.'}
            </Body1>
          ) : (
            <DataTable
              columns={COLUMNS}
              data={rows}
              getRowId={(row) => String(row.id)}
              initialSorting={[{ id: 'contract', desc: false }]}
              gridId="report-accrual" exportFileName="accrual-report.csv"
              fitToColumnSizes
            />
          )}
        </>
      )}
    </div>
  );
}
