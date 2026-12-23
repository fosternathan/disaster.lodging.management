import { useMemo } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Badge, Body1, MessageBar, MessageBarBody, MessageBarTitle, Spinner } from '@fluentui/react-components';
import { MailInboxRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { useAuth } from '../../auth/AuthContext';
import { IMPORT_OUTCOME_COLORS, IMPORT_OUTCOME_LABELS, useImportLog } from './importLog.api';
import type { ImportLogEntry } from '../../api/types';

/**
 * Every email the mailbox import has read, with its status and the reason it was imported, skipped or rejected.
 * Admins see all of them; a DR user sees the ones for their own Disaster Responses.
 */
export function ImportLogPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { user } = useAuth();
  // Every signed-in role can read the import log (DR users see only their own Disaster Responses; the API limits that).
  const allowed = !!user;
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useImportLog(allowed);

  const columns = useMemo<ColumnDef<ImportLogEntry>[]>(() => [
    {
      id: 'processedAt',
      accessorFn: (e) => new Date(e.processedAtUtc).toLocaleString(),
      header: 'Processed',
      size: 170,
      sortingFn: (a, b) => a.original.processedAtUtc.localeCompare(b.original.processedAtUtc),
    },
    {
      id: 'status',
      accessorFn: (e) => IMPORT_OUTCOME_LABELS[e.outcome] ?? e.outcome,
      header: 'Status',
      size: 170,
      cell: ({ row }) => (
        <Badge appearance="tint" color={IMPORT_OUTCOME_COLORS[row.original.outcome] ?? 'subtle'}>
          {IMPORT_OUTCOME_LABELS[row.original.outcome] ?? row.original.outcome}
        </Badge>
      ),
    },
    { id: 'reason', accessorFn: (e) => e.message, header: 'Reason / Result', size: 420 },
    { id: 'disasterResponse', accessorFn: (e) => e.disasterResponse ?? '', header: 'Disaster Response', size: 220, cell: ({ row }) => row.original.disasterResponse ?? '—' },
    { id: 'subject', accessorFn: (e) => e.subject, header: 'Email Subject', size: 300 },
    { id: 'from', accessorFn: (e) => e.fromAddress, header: 'From', size: 220 },
    { id: 'requestId', accessorFn: (e) => e.requestId ?? '', header: 'Request Id', size: 170, cell: ({ row }) => row.original.requestId ?? '—' },
    {
      id: 'receivedAt',
      accessorFn: (e) => new Date(e.receivedAtUtc).toLocaleString(),
      header: 'Received',
      size: 170,
      sortingFn: (a, b) => a.original.receivedAtUtc.localeCompare(b.original.receivedAtUtc),
    },
  ], []);

  if (!allowed) {
    return (
      <div>
        {!embedded && <PageHeader title="Import Log" icon={<MailInboxRegular />} />}
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>Access required</MessageBarTitle>
            <Body1>Only administrators and Disaster Response users can view the import log.</Body1>
          </MessageBarBody>
        </MessageBar>
      </div>
    );
  }

  return (
    <div>
      {!embedded && <PageHeader title="Import Log" icon={<MailInboxRegular />} />}
      {isLoading && <Spinner label="Loading import log..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load the import log. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {data && (
        <DataTable updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={data} columns={columns} getRowId={(e) => String(e.id)} initialSorting={[{ id: 'processedAt', desc: true }]} gridId="import-log" exportFileName="import-log.csv" />
      )}
    </div>
  );
}
