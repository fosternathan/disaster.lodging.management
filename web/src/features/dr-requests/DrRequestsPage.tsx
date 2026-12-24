import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Button, MessageBar, MessageBarBody, Spinner, tokens } from '@fluentui/react-components';
import { AddRegular, EyeRegular } from '@fluentui/react-icons';
import { ClipboardTaskColor } from '@fluentui/react-icons';
import { DataTable } from '../../components/DataTable';
import { PageHeader } from '../../components/PageHeader';
import { LodgingRequestStatusPill, LodgingRequestTypePill } from '../../components/Pills';
import { LODGING_REQUEST_ACTION_TYPE_LABELS, LODGING_REQUEST_STATUS_LABELS } from '../../api/labels';
import { useDrDisasterResponses, useDrRequests, type DrRequest } from './drRequests.api';
import { useDrSelection } from './drSelection';
import { WelcomeMessage } from '../welcome/WelcomeMessage';
import { DrRequestFormDialog } from './DrRequestFormDialog';
import { DrRequestDetailsDialog } from './DrRequestDetailsDialog';

/** The DR-only user's home screen: every request on their Disaster Responses, read-only, plus New Request. */
export function DrRequestsPage() {
  const { data: allRequests, isLoading, isError, dataUpdatedAt, isFetching } = useDrRequests();
  const selection = useDrSelection();
  // Only the Disaster Response picked in the header is listed (every request when there is no selection).
  const data = useMemo(() => (selection?.selectedId ? allRequests?.filter((r) => r.disasterResponseId === selection.selectedId) : allRequests), [allRequests, selection?.selectedId]);
  const { data: disasterResponses } = useDrDisasterResponses();
  const [createOpen, setCreateOpen] = useState(false);
  const [viewing, setViewing] = useState<DrRequest | null>(null);

  const canSubmit = (disasterResponses ?? []).some((d) => d.allowStaffRequests || d.allowClientRequests);

  const columns = useMemo<ColumnDef<DrRequest>[]>(() => [
    {
      id: 'actions',
      size: 56,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      enableHiding: false,
      enableResizing: false,
      cell: ({ row }) => (
        <Button appearance="subtle" icon={<EyeRegular />} aria-label={`View ${row.original.requestId}`} onClick={() => setViewing(row.original)} />
      ),
    },
    { id: 'requestId', accessorFn: (r) => r.requestId, header: 'Request Id', size: 190 },
    { id: 'disasterResponse', accessorFn: (r) => r.disasterResponseName ?? '', header: 'Disaster Response', size: 220 },
    { id: 'kind', accessorFn: (r) => (r.isStaff ? 'Staff' : 'Client'), header: 'Kind', size: 90 },
    {
      id: 'who',
      accessorFn: (r) => r.clientName ?? r.intake?.responderNames ?? '',
      header: 'Client / Responders',
      size: 200,
    },
    {
      id: 'type',
      accessorFn: (r) => LODGING_REQUEST_ACTION_TYPE_LABELS[r.actionType] ?? r.actionType,
      header: 'Type',
      size: 150,
      enableColumnFilter: false,
      cell: ({ row }) => <LodgingRequestTypePill type={row.original.actionType} label={LODGING_REQUEST_ACTION_TYPE_LABELS[row.original.actionType]} />,
    },
    {
      id: 'status',
      accessorFn: (r) => LODGING_REQUEST_STATUS_LABELS[r.status] ?? r.status,
      header: 'Status',
      size: 120,
      enableColumnFilter: false,
      cell: ({ row }) => <LodgingRequestStatusPill status={row.original.status} label={LODGING_REQUEST_STATUS_LABELS[row.original.status]} />,
    },
    { id: 'requestDate', accessorFn: (r) => r.requestDate, header: 'Effective Date', size: 130 },
    { id: 'rooms', accessorFn: (r) => r.numberOfRooms, header: 'Rooms', size: 80 },
    { id: 'hotel', accessorFn: (r) => r.hotelName ?? '', header: 'Hotel', size: 180, cell: ({ row }) => row.original.hotelName ?? '—' },
    { id: 'submittedBy', accessorFn: (r) => r.intake?.submitterName ?? r.submittedBy, header: 'Submitted By', size: 170 },
    { id: 'submittedAt', accessorFn: (r) => r.submittedAtUtc, header: 'Submitted', size: 170, cell: ({ row }) => new Date(row.original.submittedAtUtc).toLocaleString() },
  ], []);

  return (
    <div>
      <PageHeader
        title="Lodging Requests"
        icon={<ClipboardTaskColor style={{ color: tokens.colorBrandForeground1 }} />}
        actions={
          <Button appearance="primary" icon={<AddRegular />} disabled={!canSubmit} onClick={() => setCreateOpen(true)}>
            New Request
          </Button>
        }
      />
      <WelcomeMessage />
      {isLoading && <Spinner label="Loading requests" />}
      {isError && <MessageBar intent="error"><MessageBarBody>The requests could not be loaded.</MessageBarBody></MessageBar>}
      {disasterResponses && disasterResponses.length === 0 && (
        <MessageBar intent="info">
          <MessageBarBody>You are not assigned to any open Disaster Response yet. Ask an administrator to add you.</MessageBarBody>
        </MessageBar>
      )}
      {data && (
        <DataTable
          updatedAt={dataUpdatedAt}
          isRefreshing={isFetching}
          columns={columns}
          data={data}
          getRowId={(r) => String(r.id)}
          initialSorting={[{ id: 'requestDate', desc: true }]}
          gridId="dr-requests" exportFileName="lodging-requests.csv"
        />
      )}
      <DrRequestFormDialog open={createOpen} onOpenChange={setCreateOpen} />
      <DrRequestDetailsDialog request={viewing} onClose={() => setViewing(null)} />
    </div>
  );
}
