import { useMemo, useState } from 'react';
import { Button, MessageBar, MessageBarBody, MessageBarTitle, Spinner, Text, Tooltip } from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowUndoRegular, DeleteRegular } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { getErrorMessage } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { DELETED_TYPE_LABELS, useDeletedItems, useRestoreDeletedItem, type DeletedItem } from './deletedItems.api';

/**
 * Admin only: contracts, hotels, clients and lodging requests that were deleted. Deleting hides a record from the app; a restore
 * brings it back exactly as it was.
 */
export function DeletedItemsPage() {
  const { isAdmin } = useAuth();
  const { data, isLoading, isError } = useDeletedItems(isAdmin);
  const restore = useRestoreDeletedItem();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const columns = useMemo<ColumnDef<DeletedItem>[]>(() => [
    {
      id: 'actions',
      size: 110,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => (
        <Tooltip content="Restore" relationship="label">
          <Button
            size="small"
            appearance="subtle"
            icon={<ArrowUndoRegular />}
            aria-label={`Restore ${row.original.label}`}
            disabled={restore.isPending}
            onClick={() => {
              setNotice(null);
              setError(null);
              restore.mutate(row.original, {
                onSuccess: () => setNotice(`${row.original.label} was restored.`),
                onError: (e) => setError(getErrorMessage(e, 'The item could not be restored.')),
              });
            }}
          >
            Restore
          </Button>
        </Tooltip>
      ),
    },
    { accessorKey: 'type', header: 'Type', size: 150, cell: ({ getValue }) => DELETED_TYPE_LABELS[getValue() as DeletedItem['type']] },
    { accessorKey: 'label', header: 'Name', size: 320 },
    { accessorKey: 'hiddenAtUtc', header: 'Deleted', size: 180, cell: ({ getValue }) => (getValue() ? new Date(getValue() as string).toLocaleString() : '—') },
    { accessorKey: 'hiddenBy', header: 'By', size: 220, cell: ({ getValue }) => (getValue() as string | null) ?? '—' },
  ], [restore]);

  if (!isAdmin) {
    return (
      <div>
        <PageHeader title="Deleted Items" icon={<DeleteRegular />} />
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>Admin access required</MessageBarTitle>
            Switch to the Admin role to view deleted items.
          </MessageBarBody>
        </MessageBar>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Deleted Items" icon={<DeleteRegular />} />
      <Text as="p">
        Deleted contracts, hotels, clients and lodging requests are hidden from the app and kept here. Restore one to bring it back.
      </Text>
      {notice && (
        <MessageBar intent="success" style={{ margin: '12px 0' }}>
          <MessageBarBody>{notice}</MessageBarBody>
        </MessageBar>
      )}
      {error && (
        <MessageBar intent="error" style={{ margin: '12px 0' }}>
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {isLoading && <Spinner label="Loading deleted items..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Deleted items could not be loaded.</MessageBarBody>
        </MessageBar>
      )}
      {data && data.length === 0 && <Text>Nothing has been deleted.</Text>}
      {data && data.length > 0 && (
        <DataTable
          data={data}
          columns={columns}
          getRowId={(item) => `${item.type}-${item.id}`}
          initialSorting={[{ id: 'hiddenAtUtc', desc: true }]}
          gridId="deleted-items"
          exportFileName="deleted-items.csv"
          columnOrder={['actions', 'type', 'label', 'hiddenAtUtc', 'hiddenBy']}
        />
      )}
    </div>
  );
}
