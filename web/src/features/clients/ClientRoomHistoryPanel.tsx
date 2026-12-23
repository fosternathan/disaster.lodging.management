import { Spinner, Text, MessageBar, MessageBarBody } from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import type { RoomNumberHistoryEntry } from '../../api/types';
import { useClientRoomHistory } from './clients.api';

const columns: ColumnDef<RoomNumberHistoryEntry>[] = [
  {
    id: 'when',
    accessorFn: (e) => new Date(e.changedAtUtc).toLocaleString(),
    header: 'When',
    sortingFn: (a, b) => a.original.changedAtUtc.localeCompare(b.original.changedAtUtc),
    size: 200,
  },
  { id: 'from', accessorFn: (e) => e.oldValue ?? '', header: 'Previous Room #', cell: ({ row }) => row.original.oldValue || '—' },
  { id: 'to', accessorFn: (e) => e.newValue ?? '', header: 'New Room #', cell: ({ row }) => row.original.newValue || '(cleared)' },
  { id: 'by', accessorFn: (e) => e.changedBy, header: 'Changed By' },
];

/** The audit log for a Client's Room # — who assigned or changed it, when, and from/to what. */
export function ClientRoomHistoryPanel({ clientId }: { clientId: number }) {
  const { data, isLoading, isError } = useClientRoomHistory(clientId);

  if (isLoading) return <Spinner label="Loading room number history..." />;
  if (isError) {
    return (
      <MessageBar intent="error">
        <MessageBarBody>Couldn't load the room number history.</MessageBarBody>
      </MessageBar>
    );
  }
  if (!data || data.length === 0) return <Text>No room number has been recorded for this Client yet.</Text>;

  return (
    <DataTable
      data={data}
      columns={columns}
      getRowId={(e) => String(e.id)}
      initialSorting={[{ id: 'when', desc: true }]}
      gridId="client-room-history" exportFileName="room-number-history.csv"
    />
  );
}
