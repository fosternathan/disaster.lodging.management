import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Button,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  Tooltip,
} from '@fluentui/react-components';
import type { ColumnDef } from '@tanstack/react-table';
import { AddRegular, DeleteRegular, EditRegular, EyeRegular, AccessibilityRegular, AnimalPawPrintRegular, PeopleColor } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { DataTable } from '../../components/DataTable';
import { EntityDetailsDialog } from '../../components/EntityDetailsDialog';
import { useRecordChange } from '../../components/useRecordChange';
import { sanitizeHtml } from '../../components/RichTextEditor';
import { useLookupCategory } from '../lookups/lookups.api';
import { useAuth } from '../../auth/AuthContext';
import { useClients, useCreateClient, useDeleteClient, useUpdateClient } from './clients.api';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useDrSelection, DrSelectionStatus } from '../disaster-responses/useDrSelection';
import { ClientFormDialog, clientToFormValues, EMPTY_CLIENT_FORM, type ClientFormTab } from './ClientFormDialog';
import { getErrorMessage } from '../../api/errors';
import { CLIENT_STATUS_LABELS, formatDisasterResponse } from '../../api/labels';
import { EntityLink } from '../../components/EntityLink';
import type { Client, ClientStatus } from '../../api/types';
import { ClientStatusPill, Pill } from '../../components/Pills';
import { useRememberedSetFilter, sameSet } from '../../components/useRememberedFilter';
import { Dropdown } from '../../components/Dropdown';


const STATUS_OPTIONS: ClientStatus[] = ['New', 'Assigned', 'CheckedIn', 'CheckedOut', 'LockedOut'];

export function ClientsListPage() {
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useClients();
  const { data: disasterResponses } = useDisasterResponses();
  const { canEdit, isAdmin } = useAuth();
  const { options: petLookups } = useLookupCategory('PetType');
  const petTypeNames = (value?: string | null) =>
    (value ?? '').split(',').map((t) => t.trim()).filter(Boolean)
      .map((t) => petLookups.find((o) => String(o.id) === t || o.code === t || o.name === t)?.name ?? t).join(', ');
  const createClient = useCreateClient();
  const updateClient = useUpdateClient();
  const deleteClient = useDeleteClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const recordChange = useRecordChange({
    live: editingClient ? data?.find((r) => r.id === editingClient.id) : undefined,
    id: editingClient?.id,
    onRefresh: setEditingClient,
  });
  const [viewingClient, setViewingClient] = useState<Client | null>(null);

  // Arriving from a related-record link: open a specific Client, and/or seed the Disaster Response filter.
  const location = useLocation();
  const arrival = location.state as { editId?: number; disasterResponseId?: number; tab?: ClientFormTab } | null;
  const drSelection = useDrSelection(disasterResponses, arrival?.disasterResponseId);
  const drFilter = drSelection.selected;

  const [columnFiltersActive, setColumnFiltersActive] = useState(false);
  const [resetFiltersKey, setResetFiltersKey] = useState(0);
  const [statusFilter, setStatusFilter] = useRememberedSetFilter<ClientStatus>('clients', 'status', new Set(STATUS_OPTIONS), STATUS_OPTIONS);

  useEffect(() => {
    if (arrival?.editId && data) {
      const match = data.find((c) => c.id === arrival.editId);
      if (match) setEditingClient(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival?.editId, data]);


  const filteredData = useMemo(() => {
    if (!data) return data;
    return data.filter(
      (item) =>
        statusFilter.has(item.status) &&
        (drFilter.size === 0 || drFilter.has(item.disasterResponseId)),
    );
  }, [data, statusFilter, drFilter]);
  const disasterResponseLabel = (id: number, fallback?: string | null) => {
    const disasterResponse = disasterResponses?.find((item) => item.id === id);
    return disasterResponse ? formatDisasterResponse(disasterResponse) : fallback ?? '';
  };

  const columns: ColumnDef<Client>[] = [
    { id: 'room', size: 90, accessorFn: (item) => item.roomNumber ?? '', header: 'Room Nbr.', sortingFn: (a, b) => (a.original.roomNumber ?? '').localeCompare(b.original.roomNumber ?? ''), cell: ({ row }) => row.original.roomNumber ?? '—' },
    { id: 'los', size: 90, accessorFn: (item) => item.lengthOfStayDays, header: 'Length Of Stay', sortingFn: (a, b) => a.original.lengthOfStayDays - b.original.lengthOfStayDays, cell: ({ row }) => row.original.lengthOfStayDays },
    { id: 'rooms', size: 90, accessorFn: (item) => item.numberOfRooms, header: 'Nbr. Rooms', sortingFn: (a, b) => a.original.numberOfRooms - b.original.numberOfRooms, cell: ({ row }) => row.original.numberOfRooms },
    { id: 'status', size: 100, accessorFn: (item) => CLIENT_STATUS_LABELS[item.status], header: 'Status', enableColumnFilter: false, sortingFn: (a, b) => a.original.status.localeCompare(b.original.status), cell: ({ row }) => <ClientStatusPill status={row.original.status} /> },
    {
      id: 'initialRequestId',
      size: 130,
      accessorFn: (item) => item.initialLodgingRequestId ?? '',
      header: 'Initial Request Id',
      sortingFn: (a, b) => (a.original.initialLodgingRequestId ?? '').localeCompare(b.original.initialLodgingRequestId ?? ''),
      cell: ({ row }) => row.original.initialLodgingRequestId ? (
        <EntityLink to="/lodging-requests" search={row.original.initialLodgingRequestId} fromLabel="Clients">
          {row.original.initialLodgingRequestId}
        </EntityLink>
      ) : '—',
    },
    {
      id: 'dr',
      size: 180,
      accessorFn: (item) => disasterResponseLabel(item.disasterResponseId, item.disasterResponseName),
      header: 'Disaster Response',
      sortingFn: (a, b) => disasterResponseLabel(a.original.disasterResponseId, a.original.disasterResponseName).localeCompare(disasterResponseLabel(b.original.disasterResponseId, b.original.disasterResponseName)),
      cell: ({ row }) => (
        <EntityLink to="/disaster-responses" editId={isAdmin ? row.original.disasterResponseId : undefined} fromLabel="Clients">
          {disasterResponseLabel(row.original.disasterResponseId, row.original.disasterResponseName)}
        </EntityLink>
      ),
    },
    { id: 'name', size: 160, accessorFn: (item) => `${item.lastName}, ${item.firstName}`, header: 'Name', sortingFn: (a, b) => `${a.original.lastName}, ${a.original.firstName}`.localeCompare(`${b.original.lastName}, ${b.original.firstName}`), cell: ({ row }) => `${row.original.lastName}, ${row.original.firstName}` },
    {
      id: 'flags',
      size: 120,
      header: 'Flags',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => (
        <div style={{ display: 'flex', gap: 6 }}>
          {row.original.needsAdaRoom && (
            <Pill icon={<AccessibilityRegular />} color="brand">
              ADA
            </Pill>
          )}
          {row.original.numberOfPets > 0 && (
            <Pill icon={<AnimalPawPrintRegular />} color="warning">
              Pets
            </Pill>
          )}
        </div>
      ),
    },
    {
            id: 'actions',
            size: canEdit ? 96 : 56,
            header: '',
            enableSorting: false,
            enableColumnFilter: false,
            cell: ({ row }) => (
              <div style={{ display: 'flex', gap: 4 }}>
                {!canEdit && (
                  <Tooltip content={`View ${row.original.firstName} ${row.original.lastName}`} relationship="label">
                    <Button appearance="subtle" icon={<EyeRegular />} onClick={() => setViewingClient(row.original)} />
                  </Tooltip>
                )}
                {canEdit && (
                  <>
                <Tooltip content={`Edit ${row.original.firstName} ${row.original.lastName}`} relationship="label">
                  <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditingClient(row.original)} />
                </Tooltip>
                <Tooltip content={`Delete ${row.original.firstName} ${row.original.lastName}`} relationship="label">
                  <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => deleteClient.mutate(row.original.id)} />
                </Tooltip>
                  </>
                )}
              </div>
            ),
    } satisfies ColumnDef<Client>,
  ];

  return (
    <div>
      <PageHeader
        title="Clients"
        icon={<PeopleColor />}
        actions={
          canEdit && (
            <Button appearance="primary" icon={<AddRegular />} onClick={() => setCreateOpen(true)}>
              New Client
            </Button>
          )
        }
      />

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Dropdown
          placeholder="Status"
          multiselect
          value={[...statusFilter].map((s) => CLIENT_STATUS_LABELS[s]).join(', ')}
          selectedOptions={[...statusFilter]}
          onOptionSelect={(_, d) => {
            const next = new Set(statusFilter);
            if (d.optionValue) {
              if (next.has(d.optionValue as ClientStatus)) next.delete(d.optionValue as ClientStatus); else next.add(d.optionValue as ClientStatus);
            }
            setStatusFilter(next);
          }}
          style={{ minWidth: 160 }}
        >
          <div style={{ display: 'flex', gap: 4, padding: 4 }}>
            <Button appearance="transparent" size="small" onClick={() => setStatusFilter(new Set(STATUS_OPTIONS))}>Select all</Button>
            <Button appearance="transparent" size="small" onClick={() => setStatusFilter(new Set())}>Clear all</Button>
          </div>
          {STATUS_OPTIONS.map((s) => (
            <Option key={s} value={s}>{CLIENT_STATUS_LABELS[s]}</Option>
          ))}
        </Dropdown>
        <Dropdown
          placeholder="Disaster Response"
          multiselect
          selectedOptions={[...drFilter].map(String)}
          onOptionSelect={(_, d) => {
            const next = new Set(drFilter);
            const id = Number(d.optionValue);
            if (d.optionValue) {
              if (next.has(id)) next.delete(id); else next.add(id);
            }
            drSelection.setSelected(next);
          }}
          style={{ minWidth: 200 }}
        >
          <div style={{ display: 'flex', gap: 4, padding: 4 }}>
            <Button appearance="transparent" size="small" onClick={drSelection.selectAll}>Select all</Button>
            <Button appearance="transparent" size="small" onClick={() => drSelection.setSelected(new Set())}>Clear all</Button>
          </div>
          {disasterResponses?.map((d) => (
            <Option key={d.id} value={String(d.id)} text={`${d.droNumber} — ${d.name}`}>
              {d.droNumber} — {d.name}
            </Option>
          ))}
        </Dropdown>
        <DrSelectionStatus
          selection={drSelection}
          othersChanged={columnFiltersActive || !sameSet(statusFilter, new Set(STATUS_OPTIONS))}
          onResetOthers={() => {
            setStatusFilter(new Set(STATUS_OPTIONS));
            setResetFiltersKey((k) => k + 1);
          }}
        />
      </div>

      {isLoading && <Spinner label="Loading clients..." />}
      {isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't load clients. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {deleteClient.isError && (
        <MessageBar intent="error">
          <MessageBarBody>Couldn't delete that client — they may still have Lodging Requests.</MessageBarBody>
        </MessageBar>
      )}

      {filteredData && (
        <DataTable
          onColumnFiltersActive={setColumnFiltersActive}
          resetFiltersKey={resetFiltersKey}
          updatedAt={dataUpdatedAt}
          isRefreshing={isFetching}
          data={filteredData}
          columns={columns}
          getRowId={(item) => String(item.id)}
          initialSorting={[{ id: 'name', desc: false }]}
          gridId="clients" exportFileName="clients.csv"
          columnOrder={['actions', 'name', 'dr', 'initialRequestId', 'status', 'rooms', 'los', 'room', 'flags']}
        />
      )}

      <ClientFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialValue={EMPTY_CLIENT_FORM}
        isSubmitting={createClient.isPending}
        errorMessage={createClient.isError ? getErrorMessage(createClient.error) : null}
        onSubmit={(dto) => createClient.mutate(dto, { onSuccess: () => setCreateOpen(false) })}
      />

      {editingClient && (
        <ClientFormDialog
          key={recordChange.version}
          notice={recordChange.notice}
          mode="edit"
          open={!!editingClient}
          onOpenChange={(open) => !open && setEditingClient(null)}
          initialValue={clientToFormValues(editingClient)}
          record={editingClient}
          isSubmitting={updateClient.isPending}
          errorMessage={updateClient.isError ? getErrorMessage(updateClient.error) : null}
          onSubmit={(dto) =>
            updateClient.mutate({ id: editingClient.id, dto }, { onSuccess: () => setEditingClient(null) })
          }
          clientId={editingClient.id}
          initialTab={editingClient.id === arrival?.editId ? arrival?.tab : undefined}
        />
      )}
      {viewingClient && (
        <EntityDetailsDialog
          title={`${viewingClient.firstName} ${viewingClient.lastName}`}
          open={!!viewingClient}
          onOpenChange={(open) => !open && setViewingClient(null)}
          details={[
            { label: 'Disaster Response', value: disasterResponseLabel(viewingClient.disasterResponseId, viewingClient.disasterResponseName) },
            { label: 'Status', value: CLIENT_STATUS_LABELS[viewingClient.status] },
            { label: 'Room', value: viewingClient.roomNumber },
            { label: 'Length of Stay', value: viewingClient.lengthOfStayDays },
            { label: 'People', value: viewingClient.numberOfPeople },
            { label: 'Pets', value: viewingClient.numberOfPets },
            { label: 'Pet Types', value: [petTypeNames(viewingClient.petTypes), viewingClient.otherPetType ? `(${viewingClient.otherPetType})` : null].filter(Boolean).join(' ') || '—' },
            { label: 'Notes', value: <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(viewingClient.notes) }} /> },
          ]}
        />
      )}
    </div>
  );
}
