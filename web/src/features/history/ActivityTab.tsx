import { MessageBar, MessageBarBody, Spinner } from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { ChangeTypePill } from '../../components/Pills';
import type { AuditLogEntry } from '../../api/types';
import { useRecordHistory, type HistoryRecordType } from './recordHistory.api';

const wrapped = (value: string | null) => <span style={{ overflowWrap: 'anywhere' }}>{value}</span>;

const columns: ColumnDef<AuditLogEntry>[] = [
  { id: 'changedAt', accessorFn: (e) => new Date(e.changedAtUtc).toLocaleString(), header: 'When', sortingFn: (a, b) => a.original.changedAtUtc.localeCompare(b.original.changedAtUtc) },
  { id: 'changeType', accessorFn: (e) => e.changeType, header: 'Change', size: 120, cell: ({ row }) => <ChangeTypePill changeType={row.original.changeType} /> },
  { id: 'field', accessorFn: (e) => e.fieldName, header: 'Field', cell: ({ row }) => wrapped(row.original.fieldName) },
  { id: 'oldValue', accessorFn: (e) => e.oldValue ?? '', header: 'Old Value', cell: ({ row }) => wrapped(row.original.oldValue) },
  { id: 'newValue', accessorFn: (e) => e.newValue ?? '', header: 'New Value', cell: ({ row }) => wrapped(row.original.newValue) },
  { id: 'changedBy', accessorFn: (e) => e.changedBy, header: 'User', cell: ({ row }) => wrapped(row.original.changedBy) },
];

/** The Activity tab of a detail dialog: the audit log entries of that one record. */
export function ActivityTab({ type, id }: { type: HistoryRecordType; id: number }) {
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useRecordHistory(type, id);

  return (
    <div style={{ paddingTop: 8, minWidth: 0 }}>
      {isLoading && <Spinner label="Loading activity..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load the activity.</MessageBarBody>
        </MessageBar>
      )}
      {data?.length === 0 && (
        <MessageBar intent="info">
          <MessageBarBody>No changes recorded yet.</MessageBarBody>
        </MessageBar>
      )}
      {data && data.length > 0 && (
        <DataTable
          updatedAt={dataUpdatedAt}
          isRefreshing={isFetching}
          data={data}
          columns={columns}
          getRowId={(e) => String(e.id)}
          initialSorting={[{ id: 'changedAt', desc: true }]}
          gridId="activity"
          exportFileName={`${type}-${id}-activity.csv`}
        />
      )}
    </div>
  );
}
