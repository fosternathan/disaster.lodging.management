import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import { useLocation } from 'react-router-dom';
import { getCoreRowModel, useReactTable, type ColumnDef, type ColumnFiltersState, type ColumnSizingState, type FilterFn, type SortingState, type VisibilityState } from '@tanstack/react-table';
import {
  Button,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  makeStyles,
  tokens,
  Tooltip,
} from '@fluentui/react-components';
import { AddRegular, ArrowDownloadRegular, CopyRegular, SignatureRegular, ChevronDownRegular, ChevronRightRegular, DeleteRegular, DocumentAddRegular, DocumentDismissRegular, DocumentEditRegular, EditRegular, EyeRegular, DocumentColor } from '@fluentui/react-icons';
import { PageHeader } from '../../components/PageHeader';
import { useRecordChange } from '../../components/useRecordChange';
import { useAuth } from '../../auth/AuthContext';
import {
  useContracts,
  useCreateContractAmendment,
  useCreateContract,
  useDeleteContract,
  useDeleteContractAmendment,
  useCreateSigningDocument,
  useRemoveSigningDocument,
  useSetContractLodgingRequests,
  useUpdateContract,
  useRefreshSigningStatus,
  useUploadContractDocument,
  useDeleteContractDocument,
  useCreateContractLink,
  useDeleteContractLink,
  useSetDocumentAdminOnly,
  useSetLinkAdminOnly,
} from './contracts.api';
import { applyContractAttachments, type ContractAttachmentApi } from './contractAttachments';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useDrSelection, DrSelectionStatus } from '../disaster-responses/useDrSelection';
import { useLodgingRequests } from '../lodging-requests/lodgingRequests.api';
import { ContractFormDialog, contractToFormValues, EMPTY_CONTRACT_FORM } from './ContractFormDialog';
import { buildRows, expandableGroupKeys, filterAndSortGroups, groupContracts, type GridRow, type SortColumn } from './contractGrid';
import { AmendContractDialog } from './AmendContractDialog';
import { DuplicateContractDialog, SignedDatesDialog } from './ContractActionDialogs';
import { EditAmendmentDialog } from './EditAmendmentDialog';
import { GenerateSigningDocumentDialog, RemoveSigningDocumentDialog } from './SigningDocumentDialogs';
import { getErrorMessage } from '../../api/errors';
import { formatContractVersion, formatDisasterResponse, formatSigningStatus } from '../../api/labels';
import { EntityLink } from '../../components/EntityLink';
import { LastRefreshed } from '../../components/LastRefreshed';
import { downloadCsv } from '../../components/downloadCsv';
import { dateRangeFilter, renderColumnFilter } from '../../components/columnFilters';
import { useSavedGrid, useSaveGridPreferences } from '../../components/useGridPreferences';

/** The ids of the Contracts grid's columns (see `columns` below); saved layouts are matched against them. */
const CONTRACT_GRID_COLUMN_IDS = [
  'actions', 'contractId', 'version', 'changeDescription', 'requestId', 'vcn', 'hotel', 'disasterResponse',
  'startDate', 'endDate', 'lodgingRequestCount', 'availability', 'status', 'pandaDocStatus',
];
import type { Contract, ContractAmendment, ContractAvailability, ContractStatus, CreateContractAmendment } from '../../api/types';
import { ContractAvailabilityPill, ContractStatusPill, SigningStatusPill } from '../../components/Pills';
import { useRememberedSetFilter, sameSet } from '../../components/useRememberedFilter';
import { Dropdown } from '../../components/Dropdown';

const STATUS_OPTIONS: ContractStatus[] = ['Draft', 'Sent', 'Executed', 'Error', 'Voided'];
const AVAILABILITY_OPTIONS: ContractAvailability[] = ['Active', 'Inactive', 'Archived'];
const DEFAULT_AVAILABILITY: ContractAvailability[] = ['Active'];
const contractVersionLabel = formatContractVersion;
const SIGNING_STATUS_REFRESH_MS = GRID_REFRESH_INTERVAL_MS * 10;

const useStyles = makeStyles({
  row: {
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
    },
  },
  viewport: {
    maxHeight: 'calc(100vh - 340px)',
    overflowX: 'auto',
    overflowY: 'auto',
  },
  headerCell: {
    backgroundColor: tokens.colorNeutralBackground1,
    position: 'sticky',
    top: 0,
    zIndex: 1,
  },
  resizeHandle: {
    cursor: 'col-resize',
    height: '100%',
    position: 'absolute',
    right: 0,
    top: 0,
    width: '6px',
  },
  childRow: {
    backgroundColor: tokens.colorNeutralBackground2,
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground2Hover,
    },
  },
  indentCell: { display: 'flex', alignItems: 'center', gap: '6px' },
  toggleButton: { minWidth: '20px', width: '20px' },
  amendmentLabel: { color: tokens.colorNeutralForeground3, fontStyle: 'italic' },
});

export function ContractsListPage() {
  const styles = useStyles();
  const { data, isLoading, isError, dataUpdatedAt, isFetching } = useContracts();
  const { data: disasterResponses } = useDisasterResponses();
  const { data: lodgingRequests } = useLodgingRequests();
  const { isAdmin, canEdit } = useAuth();
  const createContract = useCreateContract();
  const createAmendment = useCreateContractAmendment();
  // The unsaved new version being edited, with what was entered in the amend dialog.
  const [amendmentDraft, setAmendmentDraft] = useState<{ contractId: number; dto: CreateContractAmendment; contract: Contract } | null>(null);
  const updateContract = useUpdateContract();
  const deleteContract = useDeleteContract();
  const deleteAmendment = useDeleteContractAmendment();
  const setLodgingRequests = useSetContractLodgingRequests();
  const uploadDocument = useUploadContractDocument();
  const deleteDocument = useDeleteContractDocument();
  const createLink = useCreateContractLink();
  const deleteLink = useDeleteContractLink();
  const setDocumentAdminOnly = useSetDocumentAdminOnly();
  const setLinkAdminOnly = useSetLinkAdminOnly();
  const [signingDates, setSigningDates] = useState<Contract | null>(null);
  const [duplicating, setDuplicating] = useState<Contract | null>(null);
  // Documents and links queued on the Contract screen are written here, after the Contract itself saves.
  const attachmentApi: ContractAttachmentApi = {
    uploadDocument: uploadDocument.mutateAsync,
    deleteDocument: deleteDocument.mutateAsync,
    createLink: createLink.mutateAsync,
    deleteLink: deleteLink.mutateAsync,
    setDocumentAdminOnly: setDocumentAdminOnly.mutateAsync,
    setLinkAdminOnly: setLinkAdminOnly.mutateAsync,
  };
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const createSigningDocument = useCreateSigningDocument();
  const removeSigningDocument = useRemoveSigningDocument();
  const refreshSigningStatus = useRefreshSigningStatus();
  const location = useLocation();
  const arrival = location.state as { availability?: ContractAvailability; editId?: number; disasterResponseId?: number } | null;
  const drSelection = useDrSelection(disasterResponses, arrival?.disasterResponseId);
  const drFilter = drSelection.selected;

  const [createOpen, setCreateOpen] = useState(false);
  const [editingContract, setEditingContract] = useState<Contract | null>(null);
  const recordChange = useRecordChange({
    live: editingContract ? data?.find((r) => r.id === editingContract.id) : undefined,
    id: editingContract?.id,
    onRefresh: setEditingContract,
    // Uploading a document or adding a link happens inside the dialog, so those are not someone else's change.
    ignore: ['documents', 'links'],
  });
  const [viewingContract, setViewingContract] = useState<Contract | null>(null);
  const [editingAmendment, setEditingAmendment] = useState<{ contractId: number; amendment: ContractAmendment } | null>(null);
  const [confirmingRemoveDocument, setConfirmingRemoveDocument] = useState<{ id: number; label: string } | null>(null);
  const [generatingDocument, setGeneratingDocument] = useState<{ id: number; label: string } | null>(null);
  // The dialogs hold a snapshot of the row; the signing buttons follow the live row so they flip right after generate/remove.
  const signingProps = (c: Contract) => {
    const live = data?.find((x) => x.id === c.id) ?? c;
    return {
      status: live.status,
      hasDocument: !!live.envelopeId,
      busy: createSigningDocument.isPending || removeSigningDocument.isPending,
      onGenerate: () => { setGeneratingDocument({ id: live.id, label: contractVersionLabel(live.contractId, live.version) }); },
      onRemove: () => setConfirmingRemoveDocument({ id: live.id, label: contractVersionLabel(live.contractId, live.version) }),
    };
  };
  const [creatingAmendmentFor, setCreatingAmendmentFor] = useState<Contract | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  const [statusFilter, setStatusFilter] = useRememberedSetFilter<ContractStatus>('contracts', 'status', new Set(STATUS_OPTIONS), STATUS_OPTIONS);
  // Only Active contracts are shown by default; Inactive and Archived are one click away in the Status filter.
  // A Home KPI tile can still hand off a focused availability filter.
  const [availabilityFilter, setAvailabilityFilter] = useRememberedSetFilter<ContractAvailability>(
    'contracts', 'availability', new Set(arrival?.availability ? [arrival.availability] : DEFAULT_AVAILABILITY), AVAILABILITY_OPTIONS, !!arrival?.availability,
  );

  const savedGrid = useSavedGrid('contracts', CONTRACT_GRID_COLUMN_IDS);
  const [sorting, setSorting] = useState<SortingState>(savedGrid.sorting ?? [{ id: 'startDate', desc: true }]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(savedGrid.columnFilters ?? []);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>({ ...savedGrid.columnSizing, actions: Math.max(248, savedGrid.columnSizing?.actions ?? 0) });
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(savedGrid.columnVisibility ?? {});
  const gridStartedWith = useRef({ sorting, columnSizing, columnVisibility, columnFilters });
  useSaveGridPreferences('contracts', { sorting, columnSizing, columnVisibility, columnFilters }, gridStartedWith.current);
  const sortColumn = (sorting[0]?.id as SortColumn | undefined) ?? 'startDate';
  const sortDirection: 'ascending' | 'descending' = sorting[0]?.desc ? 'descending' : 'ascending';

  // Ask the signing tool for each contract's current document status when the grid opens and every few minutes after. The API skips
  // contracts with no document and those already completed, so this stays cheap; a failure just leaves the old statuses.
  useEffect(() => {
    const refresh = () => refreshSigningStatus.mutate();
    refresh();
    const timer = window.setInterval(refresh, SIGNING_STATUS_REFRESH_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (arrival?.editId && data) {
      const match = data.find((c) => c.id === arrival.editId);
      if (match) setEditingContract(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival?.editId, data]);


  // Keep the open Edit dialog's Contract fresh (not just a stale snapshot from
  // when it was opened) — needed so uploading a Document/adding a Link shows
  // up immediately instead of only after closing and reopening the dialog.
  useEffect(() => {
    if (editingContract && data) {
      const fresh = data.find((c) => c.id === editingContract.id);
      if (fresh && fresh !== editingContract) setEditingContract(fresh);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const drLabel = useCallback((id: number) => {
    const disasterResponse = disasterResponses?.find((item) => item.id === id);
    return disasterResponse ? formatDisasterResponse(disasterResponse) : '';
  }, [disasterResponses]);
  const groups = useMemo(() => groupContracts(data), [data]);
  const filteredGroups = useMemo(
    () => filterAndSortGroups(groups, { statusFilter, availabilityFilter, drFilter, columnFilters, sortColumn, sortDirection, drLabel }),
    [groups, statusFilter, availabilityFilter, drFilter, columnFilters, sortColumn, sortDirection, drLabel],
  );
  const rows = useMemo(() => buildRows(filteredGroups, collapsedGroups, sortColumn, sortDirection), [filteredGroups, collapsedGroups, sortColumn, sortDirection]);
  const expandAllGroups = () => setCollapsedGroups(new Set());
  const collapseAllGroups = () => setCollapsedGroups(new Set(expandableGroupKeys(groups)));
  const columns = useMemo<ColumnDef<GridRow>[]>(
    () => [
      { id: 'actions', header: '', enableSorting: false, enableColumnFilter: false },
      { id: 'contractId', accessorFn: (row) => String(row.kind === 'contract' ? row.contract.contractId : row.parentContract.contractId), header: 'Contract Id', filterFn: 'includesString', size: 120 },
      { id: 'version', accessorFn: (row) => String(row.kind === 'contract' ? row.contract.version : row.amendment.sequence), header: 'Version', filterFn: 'includesString', size: 80 },
      { id: 'changeDescription', accessorFn: (row) => row.kind === 'contract' ? row.contract.changeDescription ?? '' : row.amendment.changeDescription, header: 'Change Description', filterFn: 'includesString', size: 220 },
      { id: 'requestId', accessorFn: (row) => row.kind === 'contract' ? row.contract.versionRequestId ?? '' : `${row.parentContract.originalRequestId ?? ''}-A${row.amendment.sequence}`, header: 'Request Id', filterFn: 'includesString' },
      { id: 'vcn', accessorFn: (row) => (row.kind === 'contract' ? row.contract : row.parentContract).staffRequestNumbers?.join(', ') ?? '', header: 'VCN Number', filterFn: 'includesString', size: 130 },
      { id: 'hotel', accessorFn: (row) => row.kind === 'contract' ? row.contract.hotelName ?? '' : row.parentContract.hotelName ?? '', header: 'Hotel', filterFn: 'includesString' },
      { id: 'disasterResponse', accessorFn: (row) => {
        const disasterResponseId = row.kind === 'contract' ? row.contract.disasterResponseId : row.parentContract.disasterResponseId;
        const disasterResponse = disasterResponses?.find((response) => response.id === disasterResponseId);
        return disasterResponse ? formatDisasterResponse(disasterResponse) : '';
      }, header: 'Disaster Response', filterFn: 'includesString' },
      { id: 'startDate', accessorFn: (row) => row.kind === 'contract' ? row.contract.startDate : row.amendment.startDate, header: 'Start Date', filterFn: dateRangeFilter as FilterFn<GridRow>, meta: { filterVariant: 'date' }, size: 110 },
      { id: 'endDate', accessorFn: (row) => row.kind === 'contract' ? row.contract.endDate : row.amendment.endDate, header: 'End Date', filterFn: dateRangeFilter as FilterFn<GridRow>, meta: { filterVariant: 'date' }, size: 110 },
      { id: 'lodgingRequestCount', accessorFn: (row) => row.kind === 'contract' ? row.contract.lodgingRequestCount : row.parentContract.lodgingRequestCount, header: 'Nbr. Lodging Requests', filterFn: 'inNumberRange', meta: { filterVariant: 'number' }, size: 130 },
      { id: 'availability', accessorFn: (row) => row.kind === 'contract' ? row.contract.availability : row.amendment.availability, header: 'Status', enableColumnFilter: false, size: 100 },
      { id: 'status', accessorFn: (row) => row.kind === 'contract' ? row.contract.status : row.amendment.status, header: 'Signed Status', enableColumnFilter: false, size: 110 },
      { id: 'pandaDocStatus', accessorFn: (row) => row.kind === 'contract' && row.contract.signingStatus ? formatSigningStatus(row.contract.signingStatus) : '', header: 'Signing Status', filterFn: 'includesString', size: 150 },
    ],
    [disasterResponses],
  );
  const contractTable = useReactTable({
    columns,
    data: rows,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => (row.kind === 'contract' ? `contract-${row.contract.id}` : `amendment-${row.amendment.id}`),
    columnResizeMode: 'onChange',
    defaultColumn: { minSize: 80, size: 160 },
    enableColumnResizing: true,
    manualSorting: true,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnSizingChange: setColumnSizing,
    onColumnVisibilityChange: setColumnVisibility,
    state: { columnFilters, columnSizing, columnVisibility, sorting },
  });
  const sortableHeaderProps = (column: SortColumn) => ({
    sortable: true as const,
    sortDirection: sortColumn === column ? sortDirection : undefined,
    onClick: contractTable.getColumn(column)?.getToggleSortingHandler(),
  });
  const filterInput = (columnId: SortColumn) => {
    const column = contractTable.getColumn(columnId);
    return column?.getCanFilter() ? renderColumnFilter(column) : null;
  };
  const headerContent = (label: string, columnId: SortColumn) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
      <span>{label}</span>
      {filterInput(columnId)}
    </div>
  );
  const visibleColumns = contractTable.getVisibleLeafColumns();
  const gridTemplateColumns = visibleColumns.map((column) => `${column.getSize()}px`).join(' ');
  const gridWidth = visibleColumns.reduce((total, column) => total + column.getSize(), 0);
  const isColumnVisible = (columnId: string) => contractTable.getColumn(columnId)?.getIsVisible() ?? false;
  const cellStyle = (columnId: string) => ({ width: contractTable.getColumn(columnId)?.getSize() });
  const columnCellStyle = (columnId: string) => isColumnVisible(columnId) ? cellStyle(columnId) : { display: 'none' };
  const headerCell = (label: string, columnId: SortColumn) => {
    const column = contractTable.getColumn(columnId);
    const header = contractTable.getFlatHeaders().find((item) => item.column.id === columnId);
    if (!column?.getIsVisible() || !header) return null;
    return (
      <TableHeaderCell
        key={columnId}
        className={styles.headerCell}
        style={{ width: column.getSize() }}
        {...sortableHeaderProps(columnId)}
      >
        {headerContent(label, columnId)}
        <div
          aria-label={`Resize ${label}`}
          className={styles.resizeHandle}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => {
            event.stopPropagation();
            column.resetSize();
          }}
          onMouseDown={header.getResizeHandler()}
          onTouchStart={header.getResizeHandler()}
        />
      </TableHeaderCell>
    );
  };
  const exportContracts = () => {
    const exportColumns = visibleColumns.filter((column) => column.id !== 'actions');
    downloadCsv(
      'contracts.csv',
      exportColumns.map((column) => typeof column.columnDef.header === 'string' ? column.columnDef.header : column.id),
      contractTable.getRowModel().rows.map((row) => exportColumns.map((column) => row.getValue(column.id) as string | number | null | undefined)),
    );
  };

  return (
    <div>
      <PageHeader
        title="Contracts"
        icon={<DocumentColor />}
        actions={
          canEdit && (
            <Button appearance="primary" icon={<AddRegular />} onClick={() => setCreateOpen(true)}>
              New Contract
            </Button>
          )
        }
      />

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Dropdown
          placeholder="Status"
          multiselect
          value={[...availabilityFilter].join(', ')}
          selectedOptions={[...availabilityFilter]}
          onOptionSelect={(_, d) => {
            const next = new Set(availabilityFilter);
            if (d.optionValue) {
              if (next.has(d.optionValue as ContractAvailability)) next.delete(d.optionValue as ContractAvailability); else next.add(d.optionValue as ContractAvailability);
            }
            setAvailabilityFilter(next);
          }}
          style={{ minWidth: 170 }}
        >
          <div style={{ display: 'flex', gap: 4, padding: 4 }}>
            <Button appearance="transparent" size="small" onClick={() => setAvailabilityFilter(new Set(AVAILABILITY_OPTIONS))}>Select all</Button>
            <Button appearance="transparent" size="small" onClick={() => setAvailabilityFilter(new Set())}>Clear all</Button>
          </div>
          {AVAILABILITY_OPTIONS.map((a) => (
            <Option key={a} value={a}>{a}</Option>
          ))}
        </Dropdown>
        <Dropdown
          placeholder="Signed Status"
          multiselect
          value={[...statusFilter].join(', ')}
          selectedOptions={[...statusFilter]}
          onOptionSelect={(_, d) => {
            const next = new Set(statusFilter);
            if (d.optionValue) {
              if (next.has(d.optionValue as ContractStatus)) next.delete(d.optionValue as ContractStatus); else next.add(d.optionValue as ContractStatus);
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
            <Option key={s} value={s}>{s}</Option>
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
          othersChanged={columnFilters.length > 0 || !sameSet(statusFilter, new Set(STATUS_OPTIONS)) || !sameSet(availabilityFilter, new Set(DEFAULT_AVAILABILITY))}
          onResetOthers={() => {
            setStatusFilter(new Set(STATUS_OPTIONS));
            setAvailabilityFilter(new Set(DEFAULT_AVAILABILITY));
            setColumnFilters([]);
          }}
        />
      </div>

      {isLoading && <Spinner label="Loading contracts..." />}
      {isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>Couldn't load contracts. Is the API running?</MessageBarBody>
        </MessageBar>
      )}
      {deleteContract.isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>Couldn't delete that contract — it may still have Lodging Requests attached.</MessageBarBody>
        </MessageBar>
      )}
      {createSigningDocument.data?.warnings?.length ? (
        <MessageBar intent="warning" style={{ marginBottom: 12 }}>
          <MessageBarBody>
            The draft was created, but check it:
            <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
              {createSigningDocument.data.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          </MessageBarBody>
        </MessageBar>
      ) : null}
      {removeSigningDocument.isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>{getErrorMessage(removeSigningDocument.error)}</MessageBarBody>
        </MessageBar>
      )}
      {createSigningDocument.isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>{getErrorMessage(createSigningDocument.error)}</MessageBarBody>
        </MessageBar>
      )}
      {deleteAmendment.isError && (
        <MessageBar intent="error" style={{ marginBottom: 12 }}>
          <MessageBarBody>Couldn't delete that amendment.</MessageBarBody>
        </MessageBar>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <Dropdown
          multiselect
          placeholder="Columns"
          selectedOptions={visibleColumns.filter((column) => column.getCanHide()).map((column) => column.id)}
          value={`${visibleColumns.filter((column) => column.getCanHide()).length} of ${contractTable.getAllLeafColumns().filter((column) => column.getCanHide()).length} columns shown`}
          onOptionSelect={(_, d) => {
            if (!d.optionValue) return;
            const column = contractTable.getColumn(d.optionValue);
            column?.toggleVisibility(!column.getIsVisible());
          }}
          style={{ minWidth: 220 }}
        >
          {contractTable.getAllLeafColumns().filter((column) => column.getCanHide()).map((column) => {
            const label = typeof column.columnDef.header === 'string' ? column.columnDef.header : column.id;
            return (
              <Option key={column.id} value={column.id} text={label}>
                {label}
              </Option>
            );
          })}
        </Dropdown>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {dataUpdatedAt ? <LastRefreshed updatedAt={dataUpdatedAt} isRefreshing={isFetching} /> : null}
          <Button appearance="secondary" icon={<ArrowDownloadRegular />} onClick={exportContracts}>
            Export CSV
          </Button>
        </div>
      </div>

      {data && (
        <div className={styles.viewport}>
        <Table style={{ minWidth: gridWidth, width: gridWidth }}>
          <TableHeader>
            <TableRow style={{ gridTemplateColumns }}>
              {isColumnVisible('actions') && (
                <TableHeaderCell className={styles.headerCell} style={{ ...cellStyle('actions'), order: -1 }}>
                  <div style={{ display: 'flex', gap: 4, padding: 4 }}>
                    <Button appearance="transparent" size="small" onClick={expandAllGroups}>Expand all</Button>
                    <Button appearance="transparent" size="small" onClick={collapseAllGroups}>Collapse all</Button>
                  </div>
                </TableHeaderCell>
              )}
              {headerCell('Contract Id', 'contractId')}
              {headerCell('Version', 'version')}
              {headerCell('Change Description', 'changeDescription')}
              {headerCell('Request Id', 'requestId')}
              {headerCell('VCN Number', 'vcn')}
              {headerCell('Hotel', 'hotel')}
              {headerCell('Disaster Response', 'disasterResponse')}
              {headerCell('Start Date', 'startDate')}
              {headerCell('End Date', 'endDate')}
              {headerCell('Nbr. Lodging Requests', 'lodgingRequestCount')}
              {headerCell('Status', 'availability')}
              {headerCell('Signed Status', 'status')}
              {headerCell('Signing Status', 'pandaDocStatus')}
            </TableRow>
          </TableHeader>
          <TableBody>
            {contractTable.getRowModel().rows.map((tableRow) => {
              const row = tableRow.original;
              if (row.kind === 'contract') {
                const { contract: item, indent, isGroupParent, hasChildren, groupKey } = row;
                const collapsed = collapsedGroups.has(groupKey);
                return (
                  <TableRow key={tableRow.id} className={indent > 0 ? styles.childRow : styles.row} style={{ gridTemplateColumns }}>
                    <TableCell style={columnCellStyle('actions')}>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {!canEdit && (
                          <Tooltip content={`View contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<EyeRegular />} onClick={() => setViewingContract(item)} />
                          </Tooltip>
                        )}
                        {canEdit && (
                          <Tooltip content={`Edit contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditingContract(item)} />
                          </Tooltip>
                        )}
                        {canEdit && (
                          <Tooltip content={`Delete contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => deleteContract.mutate(item.id)} />
                          </Tooltip>
                        )}
                        {canEdit && (
                          <Tooltip content={`Amend contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button
                              appearance="subtle"
                              icon={<DocumentEditRegular />}
                              onClick={() => {
                                setCreatingAmendmentFor(item);
                              }}
                            />
                          </Tooltip>
                        )}
                        {canEdit && item.status !== 'Voided' && (
                          <Tooltip content={`Signed dates for contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<SignatureRegular />} onClick={() => setSigningDates(item)} />
                          </Tooltip>
                        )}
                        {canEdit && !(data ?? []).some((other) => other.contractId === item.contractId && other.version > item.version) && (
                          <Tooltip content={`Duplicate contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<CopyRegular />} onClick={() => setDuplicating(item)} />
                          </Tooltip>
                        )}
                        {isAdmin && (item.status === 'Draft' || item.status === 'Error') && (item.envelopeId ? (
                          <Tooltip content={`Remove the signing document from contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<DocumentDismissRegular />} onClick={() => setConfirmingRemoveDocument({ id: item.id, label: contractVersionLabel(item.contractId, item.version) })} disabled={removeSigningDocument.isPending} />
                          </Tooltip>
                        ) : (
                          <Tooltip content={`Generate contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<DocumentAddRegular />} onClick={() => { setGeneratingDocument({ id: item.id, label: contractVersionLabel(item.contractId, item.version) }); }} disabled={createSigningDocument.isPending} />
                          </Tooltip>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell style={columnCellStyle('contractId')}>
                      <div className={styles.indentCell} style={{ paddingLeft: indent * 20 }}>
                        {isGroupParent && hasChildren ? (
                          <Tooltip content={`${collapsed ? 'Expand' : 'Collapse'} contract history ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button
                              appearance="transparent"
                              size="small"
                              className={styles.toggleButton}
                              icon={collapsed ? <ChevronRightRegular /> : <ChevronDownRegular />}
                              onClick={() => toggleGroup(groupKey)}
                            />
                          </Tooltip>
                        ) : (
                          isGroupParent && <span style={{ width: 20 }} />
                        )}
                        {item.contractId}
                      </div>
                    </TableCell>
                    <TableCell style={columnCellStyle('version')}>{item.version}</TableCell>
                    <TableCell style={columnCellStyle('changeDescription')}>{item.changeDescription ?? '—'}</TableCell>
                    <TableCell style={columnCellStyle('requestId')}>{item.versionRequestId ?? '—'}</TableCell>
                    <TableCell style={columnCellStyle('vcn')}>{item.staffRequestNumbers?.join(', ') || '—'}</TableCell>
                    <TableCell style={columnCellStyle('hotel')}>
                      <EntityLink to="/hotels" editId={canEdit ? item.hotelId : undefined} fromLabel="Contracts">
                        {item.hotelName}
                      </EntityLink>
                    </TableCell>
                    <TableCell style={columnCellStyle('disasterResponse')}>
                      <EntityLink to="/disaster-responses" editId={isAdmin ? item.disasterResponseId : undefined} fromLabel="Contracts">
                        {(() => {
                          const disasterResponse = disasterResponses?.find((response) => response.id === item.disasterResponseId);
                          return disasterResponse ? formatDisasterResponse(disasterResponse) : '';
                        })()}
                      </EntityLink>
                    </TableCell>
                    <TableCell style={columnCellStyle('startDate')}>{item.startDate}</TableCell>
                    <TableCell style={columnCellStyle('endDate')}>{item.endDate}</TableCell>
                    <TableCell style={columnCellStyle('lodgingRequestCount')}>{item.lodgingRequestCount}</TableCell>
                    <TableCell style={columnCellStyle('availability')}>
                      <ContractAvailabilityPill availability={item.availability} />
                    </TableCell>
                    <TableCell style={columnCellStyle('status')}>
                      <ContractStatusPill status={item.status} />
                    </TableCell>
                    <TableCell style={columnCellStyle('pandaDocStatus')}>
                      <SigningStatusPill status={item.signingStatus} />
                    </TableCell>
                    <TableCell style={{ display: 'none' }}>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {canEdit && (
                          <Tooltip content={`Edit contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditingContract(item)} />
                          </Tooltip>
                        )}
                        {canEdit && (
                          <Tooltip content={`Delete contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<DeleteRegular />} onClick={() => deleteContract.mutate(item.id)} />
                          </Tooltip>
                        )}
                        {canEdit && (
                          <Tooltip content={`Amend contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button
                              appearance="subtle"
                              icon={<DocumentEditRegular />}
                              onClick={() => {
                                setCreatingAmendmentFor(item);
                              }}
                            />
                          </Tooltip>
                        )}
                        {isAdmin && (item.status === 'Draft' || item.status === 'Error') && (item.envelopeId ? (
                          <Tooltip content={`Remove the signing document from contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<DocumentDismissRegular />} onClick={() => setConfirmingRemoveDocument({ id: item.id, label: contractVersionLabel(item.contractId, item.version) })} disabled={removeSigningDocument.isPending} />
                          </Tooltip>
                        ) : (
                          <Tooltip content={`Generate contract ${contractVersionLabel(item.contractId, item.version)}`} relationship="label">
                            <Button appearance="subtle" icon={<DocumentAddRegular />} onClick={() => { setGeneratingDocument({ id: item.id, label: contractVersionLabel(item.contractId, item.version) }); }} disabled={createSigningDocument.isPending} />
                          </Tooltip>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              }

              const { amendment, parentContract, indent } = row;
              return (
                <TableRow key={tableRow.id} className={styles.childRow} style={{ gridTemplateColumns }}>
                  <TableCell style={columnCellStyle('actions')}>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {canEdit && (
                        <Tooltip content={`Edit amendment ${contractVersionLabel(parentContract.contractId, amendment.sequence)}`} relationship="label">
                          <Button
                            appearance="subtle"
                            icon={<EditRegular />}
                            onClick={() => {
                              setEditingAmendment({ contractId: parentContract.id, amendment });
                            }}
                          />
                        </Tooltip>
                      )}
                      {canEdit && (
                        <Tooltip content={`Delete amendment ${contractVersionLabel(parentContract.contractId, amendment.sequence)}`} relationship="label">
                          <Button
                            appearance="subtle"
                            icon={<DeleteRegular />}
                            onClick={() => deleteAmendment.mutate({ contractId: parentContract.id, amendmentId: amendment.id })}
                          />
                        </Tooltip>
                      )}
                    </div>
                  </TableCell>
                  <TableCell style={columnCellStyle('contractId')}>
                    <div className={styles.indentCell} style={{ paddingLeft: indent * 20 }} />
                  </TableCell>
                  <TableCell style={columnCellStyle('version')}>
                    <span className={styles.amendmentLabel}>{amendment.sequence}</span>
                  </TableCell>
                  <TableCell style={columnCellStyle('changeDescription')}>
                    <span className={styles.amendmentLabel}>{amendment.changeDescription || '—'}</span>
                  </TableCell>
                  <TableCell style={columnCellStyle('requestId')}>
                    <span className={styles.amendmentLabel}>
                      {parentContract.originalRequestId ?? '—'}-A{amendment.sequence}
                    </span>
                  </TableCell>
                  <TableCell style={columnCellStyle('vcn')}>
                    <span className={styles.amendmentLabel}>{parentContract.staffRequestNumbers?.join(', ') || '—'}</span>
                  </TableCell>
                  <TableCell
                    colSpan={Number(isColumnVisible('hotel')) + Number(isColumnVisible('disasterResponse'))}
                    style={isColumnVisible('hotel') || isColumnVisible('disasterResponse') ? cellStyle('hotel') : { display: 'none' }}
                  >
                    <span className={styles.amendmentLabel}>Amendment</span>
                  </TableCell>
                  <TableCell style={columnCellStyle('startDate')}>
                    <span className={styles.amendmentLabel}>{amendment.startDate}</span>
                  </TableCell>
                  <TableCell style={columnCellStyle('endDate')}>
                    <span className={styles.amendmentLabel}>{amendment.endDate}</span>
                  </TableCell>
                  <TableCell style={columnCellStyle('lodgingRequestCount')}>{parentContract.lodgingRequestCount}</TableCell>
                  <TableCell style={columnCellStyle('availability')}>
                    <ContractAvailabilityPill availability={amendment.availability} />
                  </TableCell>
                  <TableCell style={columnCellStyle('status')}>
                    <ContractStatusPill status={amendment.status} />
                  </TableCell>
                  <TableCell style={columnCellStyle('pandaDocStatus')}>—</TableCell>
                  <TableCell style={{ display: 'none' }}>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {canEdit && (
                        <Tooltip content={`Edit amendment ${contractVersionLabel(parentContract.contractId, amendment.sequence)}`} relationship="label">
                          <Button
                            appearance="subtle"
                            icon={<EditRegular />}
                            onClick={() => {
                              setEditingAmendment({ contractId: parentContract.id, amendment });
                            }}
                          />
                        </Tooltip>
                      )}
                      {canEdit && (
                        <Tooltip content={`Delete amendment ${contractVersionLabel(parentContract.contractId, amendment.sequence)}`} relationship="label">
                          <Button
                            appearance="subtle"
                            icon={<DeleteRegular />}
                            onClick={() => deleteAmendment.mutate({ contractId: parentContract.id, amendmentId: amendment.id })}
                          />
                        </Tooltip>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        </div>
      )}

      {amendmentDraft && (
        <ContractFormDialog
          mode="edit"
          isAmendmentDraft
          open
          onOpenChange={(open) => !open && setAmendmentDraft(null)}
          initialValue={contractToFormValues(amendmentDraft.contract)}
          contractNumber={amendmentDraft.contract.contractId}
          version={amendmentDraft.contract.version}
          isSubmitting={createAmendment.isPending}
          errorMessage={createAmendment.isError ? getErrorMessage(createAmendment.error) : null}
          onSubmit={(edits) =>
            createAmendment.mutate(
              { contractId: amendmentDraft.contractId, dto: { ...amendmentDraft.dto, edits } },
              { onSuccess: () => setAmendmentDraft(null) },
            )
          }
        />
      )}

      <ContractFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        initialValue={EMPTY_CONTRACT_FORM}
        isSubmitting={createContract.isPending}
        errorMessage={createContract.isError ? getErrorMessage(createContract.error) : null}
        onSubmit={(dto, lodgingRequestIds) =>
          createContract.mutate(dto, {
            onSuccess: (created) => {
              if (lodgingRequestIds.length > 0) setLodgingRequests.mutate({ id: created.id, lodgingRequestIds });
              setCreateOpen(false);
            },
          })}
      />

      {editingContract && (
        <ContractFormDialog
          key={recordChange.version}
          notice={recordChange.notice}
          mode="edit"
          open={!!editingContract}
          onOpenChange={(open) => !open && setEditingContract(null)}
          initialValue={contractToFormValues(editingContract)}
          record={editingContract}
          isSubmitting={updateContract.isPending || setLodgingRequests.isPending || uploadDocument.isPending || createLink.isPending}
          errorMessage={
            updateContract.isError ? getErrorMessage(updateContract.error)
              : setLodgingRequests.isError ? getErrorMessage(setLodgingRequests.error)
              : attachmentError
          }
          // One Save: the Contract (hotel, details, terms), then the queued documents and links, then the attached Lodging Requests (which take the Contract's Hotel).
          onSubmit={(dto, lodgingRequestIds, attachments) => {
            setAttachmentError(null);
            updateContract.mutate({ id: editingContract.id, dto }, {
              onSuccess: async () => {
                try {
                  await applyContractAttachments(editingContract.id, attachments, attachmentApi);
                } catch (e) {
                  setAttachmentError(getErrorMessage(e));
                  return;
                }
                const before = [...editingContract.lodgingRequestIds].sort((a, b) => a - b).join(',');
                const after = [...lodgingRequestIds].sort((a, b) => a - b).join(',');
                if (before === after) setEditingContract(null);
                else setLodgingRequests.mutate({ id: editingContract.id, lodgingRequestIds }, { onSuccess: () => setEditingContract(null) });
              },
            });
          }}
          contractId={editingContract.id}
          contractNumber={editingContract.contractId}
          version={editingContract.version}
          currentLodgingRequestIds={editingContract.lodgingRequestIds}
          documents={editingContract.documents}
          links={editingContract.links}
          signing={signingProps(editingContract)}
        />
      )}
      {viewingContract && (
        <ContractFormDialog
          mode="edit"
          readOnly
          open={!!viewingContract}
          onOpenChange={(open) => !open && setViewingContract(null)}
          initialValue={contractToFormValues(viewingContract)}
          record={viewingContract}
          isSubmitting={false}
          onSubmit={() => undefined}
          contractId={viewingContract.id}
          contractNumber={viewingContract.contractId}
          version={viewingContract.version}
          currentLodgingRequestIds={viewingContract.lodgingRequestIds}
          documents={viewingContract.documents}
          links={viewingContract.links}
          signing={signingProps(viewingContract)}
        />
      )}

      <GenerateSigningDocumentDialog
        key={generatingDocument?.id ?? 'none'}
        target={generatingDocument}
        isPending={createSigningDocument.isPending}
        onClose={() => setGeneratingDocument(null)}
        onGenerate={(notes, contractTemplateId) =>
          generatingDocument &&
          createSigningDocument.mutate({ contractId: generatingDocument.id, notes, contractTemplateId }, { onSettled: () => setGeneratingDocument(null) })
        }
      />

      <RemoveSigningDocumentDialog
        target={confirmingRemoveDocument}
        isPending={removeSigningDocument.isPending}
        onClose={() => setConfirmingRemoveDocument(null)}
        onRemove={() =>
          confirmingRemoveDocument &&
          removeSigningDocument.mutate(confirmingRemoveDocument.id, { onSettled: () => setConfirmingRemoveDocument(null) })
        }
      />

      <EditAmendmentDialog key={editingAmendment?.amendment.id ?? 'none'} editing={editingAmendment} onClose={() => setEditingAmendment(null)} />

      {signingDates && <SignedDatesDialog contract={signingDates} onClose={() => setSigningDates(null)} />}
      {duplicating && <DuplicateContractDialog contract={duplicating} onClose={() => setDuplicating(null)} />}

      <AmendContractDialog
        key={creatingAmendmentFor?.id ?? 'none'}
        contract={creatingAmendmentFor}
        lodgingRequests={lodgingRequests}
        onClose={() => setCreatingAmendmentFor(null)}
        onBeforePreview={() => createAmendment.reset()}
        onPreviewed={(draft) => { setAmendmentDraft(draft); setCreatingAmendmentFor(null); }}
      />
    </div>
  );
}
