import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Field,
  Input,
  Link,
  MessageBar,
  MessageBarBody,
  Option,
  RadioGroup,
  Radio,
  Spinner,
  Textarea,
  Tooltip,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import type { ColumnDef, FilterFn } from '@tanstack/react-table';
import { AddRegular, DeleteRegular, EditRegular, ClipboardTaskColor } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { useRecordChange } from '../../components/useRecordChange';
import { DataTable } from '../../components/DataTable';
import { useRememberedSetFilter } from '../../components/useRememberedFilter';
import { dateRangeFilter } from '../../components/columnFilters';
import { useAuth } from '../../auth/AuthContext';
import type { CreateCancellationOrExtension } from '../../api/types';
import { amendmentState } from './amendments';
import {
  useCancellationOrExtensionPreview,
  useCreateCancellationOrExtension,
  useCreateLodgingRequest,
  useDeleteLodgingRequest,
  useLodgingRequests,
  useUpdateLodgingRequest,
} from './lodgingRequests.api';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useDrSelection, DrSelectionStatus } from '../disaster-responses/useDrSelection';
import { useLookupCategory } from '../lookups/lookups.api';
import { useContracts } from '../contracts/contracts.api';
import { LodgingRequestEditDialog, type LodgingRequestEditTab } from './LodgingRequestEditDialog';
import { LodgingRequestCreateDialog } from './LodgingRequestCreateDialog';
import { getErrorMessage } from '../../api/errors';
import {
  formatDisasterResponse,
  LODGING_REQUEST_ACTION_TYPE_LABELS,
  LODGING_REQUEST_STATUS_LABELS,
} from '../../api/labels';
import { EntityLink } from '../../components/EntityLink';
import type { LodgingRequest, LodgingRequestActionType, LodgingRequestStatus } from '../../api/types';
import { LodgingRequestStatusPill, LodgingRequestTypePill } from '../../components/Pills';
import { Dropdown } from '../../components/Dropdown';

const unique = (values: (string | undefined)[]) => [...new Set(values.filter((v): v is string => !!v))];
const STATUS_OPTIONS: LodgingRequestStatus[] = ['New', 'Validate', 'InProgress', 'OnHold', 'Completed', 'Cancelled'];
const ACTION_TYPE_OPTIONS: LodgingRequestActionType[] = [
  'New', 'CheckIn', 'CheckOut', 'Extension', 'LockOut', 'Modification', 'Cancellation', 'RoomHotelMove',
];

export function LodgingRequestsListPage() {
  const requestType = useLookupCategory('RequestType', LODGING_REQUEST_ACTION_TYPE_LABELS);
  const requestStatus = useLookupCategory('LodgingRequestStatus', LODGING_REQUEST_STATUS_LABELS);
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useLodgingRequests();
  const { data: disasterResponses } = useDisasterResponses();
  const { data: contracts } = useContracts();
  const { canEdit, isAdmin } = useAuth();
  const createRequest = useCreateLodgingRequest();
  const updateRequest = useUpdateLodgingRequest();
  const deleteRequest = useDeleteLodgingRequest();
  const createAmendment = useCreateCancellationOrExtension();
  const previewAmendment = useCancellationOrExtensionPreview();
  // The unsaved Cancel / Extend request being edited; nothing exists on the server until it is submitted.
  const [draft, setDraft] = useState<{ request: LodgingRequest; source: CreateCancellationOrExtension } | null>(null);

  const [open, setOpen] = useState(false);

  const [amendTarget, setAmendTarget] = useState<LodgingRequest | null>(null);
  const [amendAction, setAmendAction] = useState<'Cancellation' | 'Extension'>('Extension');
  const [amendNotes, setAmendNotes] = useState('');
  const [amendEffectiveDate, setAmendEffectiveDate] = useState('');
  const [amendEndDate, setAmendEndDate] = useState('');
  const [amendRooms, setAmendRooms] = useState(0);
  const [amendConferenceRooms, setAmendConferenceRooms] = useState(0);
  const amendmentContract = contracts?.find((contract) => contract.id === amendTarget?.contractId);
  // Rooms are in the original request's own terms, less what earlier cancellations and extensions gave up.
  const amendState = amendTarget ? amendmentState(amendTarget, data ?? []) : null;
  const amendIsStaff = !!amendState?.isStaff;
  const amendMaxRooms = amendState?.rooms ?? 0;
  const amendMaxConferenceRooms = amendState?.conferenceRooms ?? 0;
  const amendCurrentEnd = amendState?.currentEnd ?? '';
  // Optional on an extension; when given it must be after the effective date and the current end.
  const amendEndError = amendAction === 'Extension' && amendEndDate
    && ((!!amendEffectiveDate && amendEndDate <= amendEffectiveDate) || (!!amendCurrentEnd && amendEndDate <= amendCurrentEnd))
    ? 'The new end date must be after the effective date and the current end date.'
    : '';
  const [editingRequest, setEditingRequest] = useState<LodgingRequest | null>(null);
  const recordChange = useRecordChange({
    live: editingRequest ? data?.find((r) => r.id === editingRequest.id) : undefined,
    id: editingRequest?.id,
    onRefresh: setEditingRequest,
  });

  // Arriving from a related-record link: open a specific request, and/or seed the Disaster Response filter / search.
  const location = useLocation();
  const navigate = useNavigate();
  const arrival = location.state as { editId?: number; disasterResponseId?: number; search?: string; tab?: LodgingRequestEditTab } | null;
  const drSelection = useDrSelection(disasterResponses, arrival?.disasterResponseId);
  const drFilter = drSelection.selected;

  // Forget which request to open once it is closed, so a data refresh (e.g. after saving) doesn't reopen it.
  const closeEditor = () => {
    setEditingRequest(null);
    if (arrival?.editId) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: { ...arrival, editId: undefined, tab: undefined } });
    }
  };

  // Admins can add statuses and request types, so the filter options come from the lookups (plus whatever the
  // loaded requests use). The filters remember what is *hidden*, so a value added later is shown by default.
  const statusOptions = unique([...STATUS_OPTIONS, ...requestStatus.codes, ...(data ?? []).map((l) => l.status)]);
  const actionTypeOptions = unique([...ACTION_TYPE_OPTIONS, ...requestType.codes, ...(data ?? []).map((l) => l.actionType)]);
  const [columnFiltersActive, setColumnFiltersActive] = useState(false);
  const [resetFiltersKey, setResetFiltersKey] = useState(0);
  const [statusHidden, setStatusHidden] = useRememberedSetFilter<string>('lodging-requests', 'statusHidden', new Set());
  const [actionTypeHidden, setActionTypeHidden] = useRememberedSetFilter<string>('lodging-requests', 'actionTypeHidden', new Set());
  // Memoized on the option lists' contents so the filtered rows keep their identity between renders.
  const statusOptionsKey = statusOptions.join('\u0000');
  const actionTypeOptionsKey = actionTypeOptions.join('\u0000');
  const statusFilter = useMemo(
    () => new Set(statusOptions.filter((s) => !statusHidden.has(s))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [statusOptionsKey, statusHidden],
  );
  const actionTypeFilter = useMemo(
    () => new Set(actionTypeOptions.filter((a) => !actionTypeHidden.has(a))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actionTypeOptionsKey, actionTypeHidden],
  );
  const toggle = (set: Set<string>, value: string) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value); else next.add(value);
    return next;
  };

  useEffect(() => {
    if (arrival?.editId && data) {
      const match = data.find((l) => l.id === arrival.editId);
      if (match) setEditingRequest(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival?.editId, data]);


  const filteredData = useMemo(() => {
    if (!data) return data;
    return data.filter(
      (item) =>
        statusFilter.has(item.status) &&
        actionTypeFilter.has(item.actionType) &&
        (drFilter.size === 0 || drFilter.has(item.disasterResponseId)) &&
        (!arrival?.search || item.requestId === arrival.search),
    );
  }, [data, statusFilter, actionTypeFilter, drFilter, arrival?.search]);
  const disasterResponseLabel = (id: number, fallback?: string | null) => {
    const disasterResponse = disasterResponses?.find((item) => item.id === id);
    return disasterResponse ? formatDisasterResponse(disasterResponse) : fallback ?? '';
  };

  const actionColumns: ColumnDef<LodgingRequest>[] = canEdit
    ? [
        {
          id: 'actions',
          size: 220,
          header: '',
          enableSorting: false,
          enableColumnFilter: false,
          cell: ({ row }) => (
            <div style={{ display: 'flex', gap: 4 }}>
              <Tooltip content={`Edit ${row.original.requestId}`} relationship="label">
                <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditingRequest(row.original)} />
              </Tooltip>
              <Tooltip content={`Delete ${row.original.requestId}`} relationship="label">
                <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => deleteRequest.mutate(row.original.id)} />
              </Tooltip>
                              <Button
                  appearance="subtle"
                  onClick={() => {
                    setAmendTarget(amendmentState(row.original, data ?? []).base);
                    setAmendAction('Extension');
                    setAmendNotes('');
                    setAmendEffectiveDate('');
                    setAmendEndDate('');
                    setAmendRooms(0);
                    setAmendConferenceRooms(0);
                  }}
                >
                  Cancel / Extend
                </Button>
            </div>
          ),
        },
      ]
    : [];

  const columns: ColumnDef<LodgingRequest>[] = [
    { id: 'status', accessorFn: (item) => requestStatus.labelFor(item.status), header: 'Status', enableColumnFilter: false, sortingFn: (a, b) => a.original.status.localeCompare(b.original.status), cell: ({ row }) => <LodgingRequestStatusPill status={row.original.status} label={requestStatus.labelFor(row.original.status)} /> },
    {
      id: 'requestorEmail',
      accessorFn: (item) => item.requestorEmail,
      header: 'Requestor Email',
      sortingFn: (a, b) => a.original.requestorEmail.localeCompare(b.original.requestorEmail),
      cell: ({ row }) => (
        <Tooltip content={row.original.requestorEmail} relationship="description">
          <Link href={`mailto:${row.original.requestorEmail}`} style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {row.original.requestorEmail}
          </Link>
        </Tooltip>
      ),
    },
    { id: 'actionType', accessorFn: (item) => requestType.labelFor(item.actionType), header: 'Request Type', enableColumnFilter: false, sortingFn: (a, b) => a.original.actionType.localeCompare(b.original.actionType), cell: ({ row }) => <LodgingRequestTypePill type={row.original.actionType} label={requestType.labelFor(row.original.actionType)} /> },
    {
      id: 'dr',
      accessorFn: (item) => disasterResponseLabel(item.disasterResponseId, item.disasterResponseName),
      header: 'Disaster Response',
      sortingFn: (a, b) => disasterResponseLabel(a.original.disasterResponseId, a.original.disasterResponseName).localeCompare(disasterResponseLabel(b.original.disasterResponseId, b.original.disasterResponseName)),
      cell: ({ row }) => (
        <EntityLink to="/disaster-responses" editId={isAdmin ? row.original.disasterResponseId : undefined} fromLabel="Lodging Requests">
          {disasterResponseLabel(row.original.disasterResponseId, row.original.disasterResponseName)}
        </EntityLink>
      ),
    },
    { id: 'requestDate', accessorFn: (item) => item.requestDate, header: 'Effective Date', sortingFn: (a, b) => a.original.requestDate.localeCompare(b.original.requestDate), cell: ({ row }) => row.original.requestDate, filterFn: dateRangeFilter as FilterFn<LodgingRequest>, meta: { filterVariant: 'date' } },
    { id: 'vcn', accessorFn: (item) => item.staffRequestNumber ?? '', header: 'VCN Number', sortingFn: (a, b) => (a.original.staffRequestNumber ?? '').localeCompare(b.original.staffRequestNumber ?? ''), cell: ({ row }) => row.original.staffRequestNumber ?? '—' },
    { id: 'requestId', accessorFn: (item) => item.requestId, header: 'Request Id', sortingFn: (a, b) => a.original.requestId.localeCompare(b.original.requestId), cell: ({ row }) => row.original.requestId },
    ...actionColumns,
  ];

  return (
    <div>
      <PageHeader
        title="Lodging Requests"
        icon={<ClipboardTaskColor />}
        actions={
          canEdit && (
            <Button appearance="primary" icon={<AddRegular />} onClick={() => setOpen(true)}>
              New Request
            </Button>
          )
        }
      />

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Dropdown
          placeholder="Status"
          multiselect
          value={[...statusFilter].map((s) => requestStatus.labelFor(s)).join(', ')}
          selectedOptions={[...statusFilter]}
          onOptionSelect={(_, d) => d.optionValue && setStatusHidden(toggle(statusHidden, d.optionValue))}
          style={{ minWidth: 160 }}
        >
          <div style={{ display: 'flex', gap: 4, padding: 4 }}>
            <Button appearance="transparent" size="small" onClick={() => setStatusHidden(new Set())}>Select all</Button>
            <Button appearance="transparent" size="small" onClick={() => setStatusHidden(new Set(statusOptions))}>Clear all</Button>
          </div>
          {statusOptions.map((s) => (
            <Option key={s} value={s}>{requestStatus.labelFor(s)}</Option>
          ))}
        </Dropdown>
        <Dropdown
          placeholder="Request Type"
          multiselect
          value={[...actionTypeFilter].map((a) => requestType.labelFor(a)).join(', ')}
          selectedOptions={[...actionTypeFilter]}
          onOptionSelect={(_, d) => d.optionValue && setActionTypeHidden(toggle(actionTypeHidden, d.optionValue))}
          style={{ minWidth: 180 }}
        >
          <div style={{ display: 'flex', gap: 4, padding: 4 }}>
            <Button appearance="transparent" size="small" onClick={() => setActionTypeHidden(new Set())}>Select all</Button>
            <Button appearance="transparent" size="small" onClick={() => setActionTypeHidden(new Set(actionTypeOptions))}>Clear all</Button>
          </div>
          {actionTypeOptions.map((a) => (
            <Option key={a} value={a}>{requestType.labelFor(a)}</Option>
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
          style={{ minWidth: 220 }}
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
          othersChanged={columnFiltersActive || statusHidden.size > 0 || actionTypeHidden.size > 0}
          onResetOthers={() => {
            setStatusHidden(new Set());
            setActionTypeHidden(new Set());
            setResetFiltersKey((k) => k + 1);
          }}
        />
      </div>

      {isLoading && <Spinner label="Loading lodging requests..." />}
      {isError && (
        <MessageBar intent="error" style={{ marginBottom: 16 }}>
          <MessageBarBody>Couldn't load lodging requests. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {deleteRequest.isError && (
        <MessageBar intent="error" style={{ marginBottom: 16 }}>
          <MessageBarBody>Couldn't delete that request — it may still be tied to a Client or on a Contract.</MessageBarBody>
        </MessageBar>
      )}
      {filteredData && (
        <DataTable onColumnFiltersActive={setColumnFiltersActive} resetFiltersKey={resetFiltersKey} updatedAt={dataUpdatedAt} isRefreshing={isFetching} data={filteredData} columns={columns} getRowId={(item) => String(item.id)} initialSorting={[{ id: 'requestDate', desc: true }]} gridId="lodging-requests" exportFileName="lodging-requests.csv" reverseColumns />
      )}

      {/* UC-1: create a New Client or Staff request */}
      <LodgingRequestCreateDialog
        open={open}
        onOpenChange={setOpen}
        isSubmitting={createRequest.isPending}
        errorMessage={createRequest.isError ? getErrorMessage(createRequest.error) : null}
        onSubmit={(dto) => createRequest.mutate(dto, { onSuccess: () => setOpen(false) })}
      />

      {/* UC-9 / UC-10: Cancel or Extend an existing request */}
      <Dialog open={!!amendTarget} onOpenChange={(_, data) => !data.open && setAmendTarget(null)}>
        <DialogSurface style={{ maxWidth: 'min(640px, 95vw)' }}>
          <DialogBody>
            <ThemedDialogTitle>Cancel or Extend — {amendTarget?.requestId}</ThemedDialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {previewAmendment.isError && (
                <MessageBar intent="error">
                  <MessageBarBody>{getErrorMessage(previewAmendment.error)}</MessageBarBody>
                </MessageBar>
              )}
              {amendTarget && (
                <div
                  data-testid="amend-summary"
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, fontSize: 13 }}
                >
                  {!amendIsStaff && <div><strong>People:</strong> {amendTarget.numberOfPeople}</div>}
                  <div><strong>Rooms:</strong> {amendMaxRooms}</div>
                  <div><strong>Current end date:</strong> {amendCurrentEnd || 'not set'}</div>
                  {amendIsStaff ? (
                    <>
                      <div><strong>Staff beds needed:</strong> {amendTarget.staffRoomsNeeded}</div>
                      <div><strong>Staff ADA beds needed:</strong> {amendTarget.staffAdaRoomsNeeded}</div>
                      <div><strong>Staff conference needed:</strong> {amendMaxConferenceRooms}</div>
                    </>
                  ) : (
                    amendmentContract && (
                      <>
                        <div><strong>Contract single:</strong> {amendmentContract.singleRoomCount}</div>
                        <div><strong>Contract double:</strong> {amendmentContract.doubleRoomCount}</div>
                        <div><strong>Contract ADA:</strong> {amendmentContract.adaRoomCount}</div>
                      </>
                    )
                  )}
                  <div><strong>Current dates:</strong> {amendmentContract ? `${amendmentContract.startDate} to ${amendmentContract.endDate}` : amendTarget.requestDate}</div>
                </div>
              )}
              <Field label="Action">
                <RadioGroup layout="horizontal" value={amendAction} onChange={(_, d) => setAmendAction(d.value as 'Cancellation' | 'Extension')}>
                  <Radio value="Extension" label="Extension" />
                  <Radio value="Cancellation" label="Cancellation" />
                </RadioGroup>
              </Field>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <Field label={'Rooms to Cancel'}>
                  <Input type="number" min={0} value={String(amendRooms)} onChange={(_, d) => setAmendRooms(Math.max(0, Number(d.value) || 0))} />
                </Field>
                {amendIsStaff && (
                  <Field label="Conference Rooms to Cancel">
                    <Input type="number" min={0} value={String(amendConferenceRooms)} onChange={(_, d) => setAmendConferenceRooms(Math.max(0, Number(d.value) || 0))} />
                  </Field>
                )}
              </div>
              <Field label="Effective Date">
                <Input type="date" value={amendEffectiveDate} onChange={(_, d) => setAmendEffectiveDate(d.value)} />
              </Field>
              {amendAction === 'Extension' && (
                <Field label="New End Date" hint="Leave blank to keep the current end date." validationState={amendEndError ? 'error' : 'none'} validationMessage={amendEndError || undefined}>
                  <Input type="date" value={amendEndDate} onChange={(_, d) => setAmendEndDate(d.value)} />
                </Field>
              )}
              <Field label="Notes" hint="Optional.">
                <Textarea value={amendNotes} onChange={(_, d) => setAmendNotes(d.value)} />
              </Field>
              <MessageBar intent="info">
                <MessageBarBody>
                  If the original request is on an Executed Contract, a new draft Contract version is created with an
                  automatic change description. Update the Contract's room details there if needed.
                </MessageBarBody>
              </MessageBar>
            </DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button appearance="secondary">Close</Button>
              </DialogTrigger>
              <Button
                appearance="primary"
                disabled={previewAmendment.isPending || !!amendEndError}
                onClick={() => {
                  if (!amendTarget) return;
                  const source: CreateCancellationOrExtension = {
                    existingLodgingRequestId: amendTarget.id,
                    actionType: amendAction,
                    roomsToCancel: amendRooms,
                    adaRoomsToCancel: 0,
                    conferenceRoomsToCancel: amendIsStaff ? amendConferenceRooms : 0,
                    notes: amendNotes.trim() || null,
                    effectiveDate: amendEffectiveDate || null,
                    newCheckOutDate: amendAction === 'Extension' ? amendEndDate || null : null,
                  };
                  // Nothing is saved yet: the new request opens for editing first.
                  previewAmendment.mutate(source, {
                    onSuccess: (request) => {
                      setAmendTarget(null);
                      createAmendment.reset();
                      setDraft({ request, source });
                    },
                  });
                }}
              >
                Submit
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>

      {draft && (
        <LodgingRequestEditDialog
          target={draft.request}
          isDraft
          open
          onOpenChange={(open) => !open && setDraft(null)}
          isSubmitting={createAmendment.isPending}
          errorMessage={createAmendment.isError ? getErrorMessage(createAmendment.error) : null}
          onSubmit={(edits) => createAmendment.mutate({ ...draft.source, edits }, { onSuccess: () => setDraft(null) })}
        />
      )}

      {editingRequest && (
        <LodgingRequestEditDialog
          key={recordChange.version}
          notice={recordChange.notice}
          target={editingRequest}
          open={!!editingRequest}
          onOpenChange={(open) => !open && closeEditor()}
          initialTab={editingRequest.id === arrival?.editId ? arrival.tab : undefined}
          isSubmitting={updateRequest.isPending}
          errorMessage={updateRequest.isError ? getErrorMessage(updateRequest.error) : null}
          onSubmit={(dto) => updateRequest.mutate({ id: editingRequest.id, dto }, { onSuccess: closeEditor })}
        />
      )}
    </div>
  );
}
