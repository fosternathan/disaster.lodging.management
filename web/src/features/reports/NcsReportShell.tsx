import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Body1, Button, Caption1, Card, Field, Input, MessageBar, MessageBarBody, Spinner, Subtitle2, Title3, makeStyles } from '@fluentui/react-components';
import { ArrowSyncRegular, DataBarVerticalRegular } from '@fluentui/react-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import type { Client, Contract, DisasterResponse, Hotel, LodgingRequest, Report } from '../../api/types';
import { useClients } from '../clients/clients.api';
import { useContracts } from '../contracts/contracts.api';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useDrSelection, DrSelectionStatus } from '../disaster-responses/useDrSelection';
import { useHotels } from '../hotels/hotels.api';
import { useLodgingRequests } from '../lodging-requests/lodgingRequests.api';
import { ReportIcon } from './ReportIcon';
import { MultiFilter } from './MultiFilter';
import { todayIso } from './accrualReport';
import { filterByDisasterResponse, type NcsInputs } from './ncsReport';

const useStyles = makeStyles({
  summary: { display: 'flex', flexWrap: 'wrap', gap: '16px', marginBottom: '16px' },
  card: { flex: '1 1 200px', maxWidth: '280px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '4px' },
  controls: { display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px', marginBottom: '8px' },
  note: { marginBottom: '16px', display: 'block' },
});

export const formatMoney = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
export const formatCount = (value: number) => new Intl.NumberFormat('en-US').format(value);
export const formatDate = (iso: string) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${m}/${d}/${y}` : iso;
};

/** Everything the NCS reports are built from, re-read when the page opens, on Refresh and every 30 seconds. */
export function useNcsData() {
  const contracts = useContracts();
  const requests = useLodgingRequests();
  const clients = useClients();
  const hotels = useHotels();
  const disasterResponses = useDisasterResponses();
  const queries = [contracts, requests, clients, hotels, disasterResponses];
  return {
    contracts: contracts.data as Contract[] | undefined,
    requests: requests.data as LodgingRequest[] | undefined,
    clients: clients.data as Client[] | undefined,
    hotels: hotels.data as Hotel[] | undefined,
    disasterResponses: disasterResponses.data as DisasterResponse[] | undefined,
    isLoading: queries.some((q) => q.isLoading),
    isError: queries.some((q) => q.isError),
    isFetching: queries.some((q) => q.isFetching),
    updatedAt: contracts.dataUpdatedAt,
    refetch: () => queries.forEach((q) => void q.refetch()),
  };
}

export interface NcsReportShellProps<T extends { disasterResponseId: number }> {
  report: Report;
  data: ReturnType<typeof useNcsData>;
  /** Builds this page's rows from the data and the chosen report date. Must be a stable (module-level) function. */
  build: (inputs: NcsInputs) => T[];
  columns: ColumnDef<T>[];
  getRowId: (row: T) => string;
  initialSortColumn: string;
  exportFileName: string;
  /** Show the Report Date picker (for pages with "today" figures). */
  withDate?: boolean;
  note: string;
  summary?: (rows: T[]) => { label: string; value: string }[];
}

/**
 * The frame shared by the three NCS Dashboard pages: title, Power BI button (when the report has an embed and it is
 * switched on), the Disaster Response slicer, an optional Report Date, Refresh / Reset, summary cards and the grid.
 */
export function NcsReportShell<T extends { disasterResponseId: number }>({ report, data, build, columns, getRowId, initialSortColumn, exportFileName, withDate, note, summary }: NcsReportShellProps<T>) {
  const styles = useStyles();
  const navigate = useNavigate();
  const [reportDate, setReportDate] = useState(() => todayIso());

  const asOf = reportDate || todayIso();
  const { contracts, requests, clients, hotels, disasterResponses, isLoading, isError } = data;
  const drSelection = useDrSelection(disasterResponses);
  const droIds = drSelection.picked;
  const all = useMemo(
    () => (isLoading || isError || !contracts || !requests || !clients || !hotels || !disasterResponses ? null : build({ contracts, requests, clients, hotels, disasterResponses, asOf })),
    [build, isLoading, isError, contracts, requests, clients, hotels, disasterResponses, asOf],
  );
  const rows = useMemo(() => (all ? filterByDisasterResponse(all, droIds) : []), [all, droIds]);
  const updated = data.updatedAt ? new Date(data.updatedAt).toLocaleTimeString() : null;
  const showPowerBi = !!report.embedUrl && report.showPowerBiButton !== false;
  const cards = summary?.(rows) ?? [];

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
        {withDate && (
          <Field label="Report Date">
            <Input type="date" aria-label="Report Date" value={reportDate} max="9999-12-31" onChange={(_, d) => setReportDate(d.value)} />
          </Field>
        )}
        <MultiFilter
          label="Disaster Response"
          width={300}
          options={(data.disasterResponses ?? []).map((d) => ({ value: String(d.id), label: `${d.droNumber} ${d.name}` }))}
          selected={new Set([...droIds].map(String))}
          onChange={(next) => drSelection.setSelected(new Set([...next].map(Number)))}
        />
        <DrSelectionStatus selection={drSelection} withReset={false} />
        <Button icon={<ArrowSyncRegular />} onClick={data.refetch} disabled={data.isFetching}>
          Refresh
        </Button>
        <Button
          appearance="subtle"
          onClick={() => {
            drSelection.reset();
            setReportDate(todayIso());
          }}
        >
          Reset
        </Button>
      </div>
      <Caption1 className={styles.note}>
        {withDate ? `"Today" figures are as of ${formatDate(asOf)}. ` : ''}
        {note}
        {updated ? ` Data read at ${updated}.` : ''}
      </Caption1>

      {data.isLoading && <Spinner label="Loading report data..." />}
      {data.isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>Couldn't load the report data. Is the API running?</MessageBarBody>
        </MessageBar>
      )}

      {all && (
        <>
          {cards.length > 0 && rows.length > 0 && (
            <div className={styles.summary}>
              {cards.map((c) => (
                <Card key={c.label} className={styles.card}>
                  <Caption1>{c.label}</Caption1>
                  <Title3>{c.value}</Title3>
                </Card>
              ))}
            </div>
          )}
          {rows.length === 0 ? (
            <Body1>
              <Subtitle2>Nothing to report.</Subtitle2> {all.length === 0 ? 'There is no data for this report yet.' : 'Nothing matches the filter.'}
            </Body1>
          ) : (
            <DataTable
              columns={columns}
              data={rows}
              getRowId={getRowId}
              initialSorting={[{ id: initialSortColumn, desc: false }]}
              gridId={`report-${exportFileName.replace(/\.csv$/, '')}`} exportFileName={exportFileName}
              fitToColumnSizes
            />
          )}
        </>
      )}
    </div>
  );
}
