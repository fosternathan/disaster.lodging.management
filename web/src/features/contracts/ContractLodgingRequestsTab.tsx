import { useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Button,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  SearchBox,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tooltip,
} from '@fluentui/react-components';
import { DeleteRegular, EditRegular } from '@fluentui/react-icons';
import { DataTable } from '../../components/DataTable';
import { Dropdown } from '../../components/Dropdown';
import { LodgingRequestStatusPill, LodgingRequestTypePill } from '../../components/Pills';
import { LODGING_REQUEST_ACTION_TYPE_LABELS, LODGING_REQUEST_STATUS_LABELS } from '../../api/labels';
import type { LodgingRequest, ReservationType } from '../../api/types';
import { LodgingRequestDetailsPanel } from '../lodging-requests/LodgingRequestDetailsPanel';
import { useLodgingRequests } from '../lodging-requests/lodgingRequests.api';
import { useLookupCategory } from '../lookups/lookups.api';
import { canAttachRequestToContract } from './lodgingRequestEligibility';
import { useTabStyles } from './contractTabStyles';

interface ContractLodgingRequestsTabProps {
  /** The Disaster Response chosen on the Details tab; narrows the list of requests that can be added. */
  disasterResponseId: number;
  reservationType: ReservationType;
  selectedIds: Set<number>;
  onChange: (ids: Set<number>) => void;
}

/** The Lodging Requests tab: the requests on this contract, a picker to add more, and the request's own edit panel. */
export function ContractLodgingRequestsTab({ disasterResponseId, reservationType, selectedIds, onChange }: ContractLodgingRequestsTabProps) {
  const tab = useTabStyles();
  const requestTypeLabels = useLookupCategory('RequestType', LODGING_REQUEST_ACTION_TYPE_LABELS);
  const requestStatusLabels = useLookupCategory('LodgingRequestStatus', LODGING_REQUEST_STATUS_LABELS);
  const { data: disasterResponseLodgingRequests } = useLodgingRequests(disasterResponseId || undefined);
  const [lrPickerOpen, setLrPickerOpen] = useState(false);
  const [lrSearch, setLrSearch] = useState('');
  const [editingLodgingRequest, setEditingLodgingRequest] = useState<LodgingRequest | null>(null);

  // A request can be attached to several contracts, so every request in the Disaster Response is eligible.
  const eligibleLodgingRequests = disasterResponseLodgingRequests ?? [];
  const lrRequestor = (l: LodgingRequest) => l.clientDisplayName ?? l.staffRequestNumber ?? 'Staff';
  const lrRooms = (l: LodgingRequest) => l.numberSingleRoomsAssigned + l.numberDoubleRoomsAssigned + l.numberAdaRoomsAssigned;
  const attachedLodgingRequests = eligibleLodgingRequests.filter((l) => selectedIds.has(l.id));

  const attachedColumns: ColumnDef<LodgingRequest>[] = [
    {
      id: 'actions',
      size: 112,
      header: '',
      enableSorting: false,
      enableColumnFilter: false,
      cell: ({ row }) => (
        <div style={{ display: 'flex', gap: 4 }}>
          <Tooltip content={`View / edit ${row.original.requestId}`} relationship="label">
            <Button appearance="subtle" icon={<EditRegular />} onClick={() => setEditingLodgingRequest(row.original)} />
          </Tooltip>
          <Tooltip content={`Remove ${row.original.requestId}`} relationship="label">
            <Button
              appearance="subtle"
              icon={<DeleteRegular />}
              onClick={() => {
                const next = new Set(selectedIds);
                next.delete(row.original.id);
                onChange(next);
              }}
            />
          </Tooltip>
        </div>
      ),
    },
    { id: 'requestId', size: 130, accessorFn: (l) => l.requestId, header: 'Request Id', cell: ({ row }) => row.original.requestId },
    { id: 'requestor', size: 180, accessorFn: (l) => lrRequestor(l), header: 'Requestor', cell: ({ row }) => lrRequestor(row.original) },
    { id: 'type', size: 120, accessorFn: (l) => requestTypeLabels.labelFor(l.actionType), header: 'Type', cell: ({ row }) => <LodgingRequestTypePill type={row.original.actionType} label={requestTypeLabels.labelFor(row.original.actionType)} /> },
    { id: 'status', size: 130, accessorFn: (l) => requestStatusLabels.labelFor(l.status), header: 'Status', cell: ({ row }) => <LodgingRequestStatusPill status={row.original.status} label={requestStatusLabels.labelFor(row.original.status)} /> },
    { id: 'rooms', size: 90, accessorFn: (l) => lrRooms(l), header: 'Rooms', cell: ({ row }) => lrRooms(row.original) },
    { id: 'requestDate', size: 130, accessorFn: (l) => l.requestDate, header: 'Request Date', cell: ({ row }) => row.original.requestDate },
  ];
  const pickableLodgingRequests = eligibleLodgingRequests.filter((l) => {
    if (selectedIds.has(l.id)) return false;
    if (!canAttachRequestToContract(reservationType, l)) return false;
    const q = lrSearch.trim().toLowerCase();
    if (!q) return true;
    return [l.requestId, l.staffRequestNumber, lrRequestor(l), requestTypeLabels.labelFor(l.actionType), requestStatusLabels.labelFor(l.status)]
      .some((s) => (s ?? '').toLowerCase().includes(q));
  });

  return (
        <div className={tab.tabPanel} style={{ paddingTop: 4 }}>
          {editingLodgingRequest ? (
            <LodgingRequestDetailsPanel target={editingLodgingRequest} onClose={() => setEditingLodgingRequest(null)} />
          ) : (
          <>
          <Popover open={lrPickerOpen} onOpenChange={(_, d) => setLrPickerOpen(d.open)} positioning={{ position: 'below', align: 'start', fallbackPositions: ['above'], autoSize: 'height-always', overflowBoundary: typeof document !== 'undefined' ? document.body : undefined, overflowBoundaryPadding: 8 }} trapFocus>
            <PopoverTrigger disableButtonEnhancement>
              <Dropdown
                placeholder={disasterResponseId ? 'Add a Lodging Request...' : 'Add a Lodging Request (select a Disaster Response on the Details tab to filter)...'}
                value=""
                selectedOptions={[]}
                open={false}
                onClick={() => setLrPickerOpen((o) => !o)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                    e.preventDefault();
                    setLrPickerOpen(true);
                  }
                }}
                style={{ maxWidth: 560 }}
              />
            </PopoverTrigger>
            <PopoverSurface style={{ width: 'min(820px, 90vw)', padding: 12, overflowY: 'auto' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <SearchBox placeholder="Search by request id, VCN number, requestor, type or status..." value={lrSearch} onChange={(_, d) => setLrSearch(d.value)} />
                <div style={{ maxHeight: 300, overflow: 'auto' }}>
                  {/* A minimum width keeps the columns readable on phones; the wrapper scrolls sideways instead of squeezing them. */}
                  <Table size="small" style={{ minWidth: 740 }}>
                    <TableHeader>
                      <TableRow>
                        <TableHeaderCell style={{ flex: '1 1 0', minWidth: 110 }}>Request Id</TableHeaderCell>
                        <TableHeaderCell style={{ width: 120 }}>VCN Number</TableHeaderCell>
                        <TableHeaderCell style={{ flex: '2 1 0', minWidth: 160 }}>Requestor</TableHeaderCell>
                        <TableHeaderCell style={{ width: 110 }}>Type</TableHeaderCell>
                        <TableHeaderCell style={{ width: 110 }}>Status</TableHeaderCell>
                        <TableHeaderCell style={{ width: 70 }}>Rooms</TableHeaderCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pickableLodgingRequests.length === 0 && (
                        <TableRow><TableCell colSpan={6}>No matching Lodging Requests available{disasterResponseId ? ' in this Disaster Response' : ''}.</TableCell></TableRow>
                      )}
                      {pickableLodgingRequests.map((l) => (
                        <TableRow
                          key={l.id}
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            onChange(new Set([...selectedIds, l.id]));
                            setLrPickerOpen(false);
                            setLrSearch('');
                          }}
                        >
                          <TableCell style={{ flex: '1 1 0', minWidth: 110 }}>{l.requestId}</TableCell>
                          <TableCell style={{ width: 120 }}>{l.staffRequestNumber || '—'}</TableCell>
                          <TableCell style={{ flex: '2 1 0', minWidth: 160 }}>{lrRequestor(l)}</TableCell>
                          <TableCell style={{ width: 110 }}>{requestTypeLabels.labelFor(l.actionType)}</TableCell>
                          <TableCell style={{ width: 110 }}>{requestStatusLabels.labelFor(l.status)}</TableCell>
                          <TableCell style={{ width: 70 }}>{lrRooms(l)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </PopoverSurface>
          </Popover>
          <DataTable
            data={attachedLodgingRequests}
            columns={attachedColumns}
            getRowId={(l) => String(l.id)}
            initialSorting={[{ id: 'requestDate', desc: true }]}
            gridId="contract-lodging-requests" fitToColumnSizes exportFileName="contract-lodging-requests.csv"
          />
          {attachedLodgingRequests.length === 0 && <span className={tab.sectionLabel}>No Lodging Requests on this Contract yet. Use the list above to add one.</span>}
          </>
          )}
        </div>
  );
}
