import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from '../../components/DataTable';
import { DataField } from '../../components/DataField';
import {
  Button,
  Caption1,
  Field,
  Input,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Link,
  MessageBar,
  MessageBarBody,
  Tab,
  TabList,
  makeStyles,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { ActivityTab } from '../history/ActivityTab';
import { useHotels } from '../hotels/hotels.api';
import { useContracts } from '../contracts/contracts.api';
import { useLodgingRequests } from './lodgingRequests.api';
import { useClients, useUpdateClient } from '../clients/clients.api';
import { sanitizeHtml } from '../../components/RichTextEditor';
import { roomCountRequired } from './amendments';
import { LodgingRequestGeneralForm, type LodgingRequestFormFields } from './LodgingRequestGeneralForm';
import type { Client, ContractAvailability, LodgingRequest, UpdateLodgingRequest, UpsertClient } from '../../api/types';
import { formatAddress } from '../../utils/address';
import { tabLabel } from '../../utils/tabLabel';
import { GoToButton } from '../../components/GoToButton';
import { ContractAvailabilityPill } from '../../components/Pills';
import { buildRoomAssignmentRows, RoomAssignmentGrid } from './RoomAssignmentGrid';

const useStyles = makeStyles({
  surface: { width: 'min(1400px, 96vw)', maxWidth: 'min(1400px, 96vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', minWidth: 0, overflowX: 'hidden' },
  tabPanel: { display: 'flex', flexDirection: 'column', flexShrink: 0, gap: '16px', minHeight: '420px', paddingTop: '8px' },
  footerInfo: { marginRight: 'auto', display: 'flex', flexDirection: 'column' },
});

export function lodgingRequestToFormValues(item: LodgingRequest): UpdateLodgingRequest {
  return {
    rowVersion: item.rowVersion,
    requestorName: item.requestorName ?? '',
    requestorEmail: item.requestorEmail,
    requestDate: item.requestDate,
    status: item.status,
    notes: item.notes ?? '',
    hotelId: item.hotelId ?? null,
    contractId: item.contractId ?? null,
    numberSingleRoomsAssigned: item.numberSingleRoomsAssigned,
    numberDoubleRoomsAssigned: item.numberDoubleRoomsAssigned,
    numberAdaRoomsAssigned: item.numberAdaRoomsAssigned,
    numberConferenceRoomsAssigned: item.numberConferenceRoomsAssigned ?? 0,
    numberOfPeople: item.numberOfPeople,
    needsAdaRoom: item.needsAdaRoom,
    lengthOfStayDays: item.lengthOfStayDays,
    staffRoomsNeeded: item.staffRoomsNeeded,
    staffAdaRoomsNeeded: item.staffAdaRoomsNeeded,
    staffConferenceRoomsNeeded: item.staffConferenceRoomsNeeded ?? 0,
    actionType: item.actionType,
    clientId: item.clientId ?? null,
    isStaff: item.clientId == null,
    disasterResponseId: item.disasterResponseId,
    staffRequestNumber: item.staffRequestNumber ?? '',
    includeOnReservationReport: item.includeOnReservationReport,
    numberOfRooms: item.numberOfRooms,
    requestId: item.requestId,
  };
}

interface ContractRow {
  key: string;
  id: number;
  contractId: number;
  version: string;
  start: string;
  end: string;
  status: string;
}

interface HotelRow {
  id: number;
  name: string;
  address: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
}

export type LodgingRequestEditTab = 'general' | 'client' | 'supporting' | 'contracts' | 'hotel' | 'activity';

interface LodgingRequestEditDialogProps {
  /** Shown at the top of the dialog, e.g. the 'record was changed' banner. */
  notice?: ReactNode;
  target: LodgingRequest;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: UpdateLodgingRequest) => void;
  /** The tab to open on, used when returning here from a related Hotel, Contract or Client. */
  initialTab?: LodgingRequestEditTab;
  /** The target has not been saved yet. */
  isDraft?: boolean;
}


export function LodgingRequestEditDialog({ notice, target, open, onOpenChange, isSubmitting, errorMessage, onSubmit, initialTab, isDraft }: LodgingRequestEditDialogProps) {
  const styles = useStyles();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: hotels } = useHotels();
  const { data: contracts } = useContracts();
  const { data: allRequests } = useLodgingRequests();
  const [form, setForm] = useState<UpdateLodgingRequest>(lodgingRequestToFormValues(target));
  const [selectedTab, setSelectedTab] = useState<LodgingRequestEditTab>(initialTab ?? 'general');
  const { data: clients } = useClients();
  const updateClient = useUpdateClient();
  const client = clients?.find((c) => c.id === target.clientId);
  type ClientEdits = Pick<UpsertClient, 'checkInDate' | 'checkOutDate' | 'lockoutDate' | 'lockoutReason' | 'roomNumber'>;
  const clientEditsFrom = (c?: Client): ClientEdits => ({
    checkInDate: c?.checkInDate ?? null,
    checkOutDate: c?.checkOutDate ?? null,
    lockoutDate: c?.lockoutDate ?? null,
    lockoutReason: c?.lockoutReason ?? null,
    roomNumber: c?.roomNumber ?? null,
  });
  const [clientEdits, setClientEdits] = useState<ClientEdits>(clientEditsFrom(client));
  useEffect(() => {
    setClientEdits(clientEditsFrom(client));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id, client?.modifiedAtUtc, open]);

  useEffect(() => {
    if (open) {
      setForm(lodgingRequestToFormValues(target));
      setSelectedTab(initialTab ?? 'general');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, target.id]);

  /** Opens a related record, stamping this history entry so Back (breadcrumb or browser) reopens this request on the tab it was opened from. */
  const goToRelatedRecord = useCallback((path: string, editId: number) => {
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: { ...(location.state as object | null), editId: target.id, tab: selectedTab },
    });
    navigate(path, { state: { editId, fromLabel: `Lodging Request ${target.requestId}` } });
  }, [navigate, location, selectedTab, target.id, target.requestId]);

  const isStaff = form.isStaff === true;

  // The shared General form works on fully-populated values; the update DTO has optional fields.
  const formValues: LodgingRequestFormFields = {
    isStaff,
    requestId: form.requestId ?? '',
    disasterResponseId: form.disasterResponseId ?? 0,
    clientId: form.clientId ?? null,
    requestorName: form.requestorName ?? '',
    requestorEmail: form.requestorEmail,
    requestDate: form.requestDate,
    actionType: form.actionType ?? 'New',
    status: form.status,
    includeOnReservationReport: form.includeOnReservationReport ?? false,
    numberOfRooms: form.numberOfRooms ?? 0,
    lengthOfStayDays: form.actionType === 'Cancellation' ? 0 : form.lengthOfStayDays,
    staffRoomsNeeded: form.staffRoomsNeeded,
    staffAdaRoomsNeeded: form.staffAdaRoomsNeeded,
    staffConferenceRoomsNeeded: form.staffConferenceRoomsNeeded ?? 0,
    staffRequestNumber: form.staffRequestNumber ?? '',
    notes: form.notes ?? '',
  };

  const relatedContracts = useMemo(
    () =>
      (contracts ?? [])
        .filter((c) => c.id === target.contractId || c.lodgingRequestIds.includes(target.id))
        .flatMap((c) => [
          { key: `c${c.id}`, id: c.id, contractId: c.contractId, version: 'Original', start: c.startDate, end: c.endDate, status: c.availability },
          ...c.amendments.map((a) => ({ key: `a${a.id}`, id: c.id, contractId: c.contractId, version: a.amendmentId, start: a.startDate ?? c.startDate, end: a.endDate ?? c.endDate, status: c.availability })),
        ]),
    [contracts, target.contractId, target.id],
  );

  // Hotels assigned to this request: the one sourced on the request itself plus those of its contracts.
  const assignedHotels = useMemo<HotelRow[]>(() => {
    const ids = new Set<number>();
    if (target.hotelId != null) ids.add(target.hotelId);
    (contracts ?? [])
      .filter((c) => c.id === target.contractId || c.lodgingRequestIds.includes(target.id))
      .forEach((c) => ids.add(c.hotelId));
    return (hotels ?? [])
      .filter((h) => ids.has(h.id))
      .map((h) => ({
        id: h.id,
        name: h.name,
        address: formatAddress(h),
        contactName: h.contactName ?? '',
        contactPhone: h.contactPhone ?? '',
        contactEmail: h.contactEmail ?? '',
      }));
  }, [contracts, hotels, target.contractId, target.hotelId, target.id]);

  const hotelColumns = useMemo<ColumnDef<HotelRow>[]>(
    () => [
      {
        id: 'actions',
        size: 56,
        header: '',
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => (
          <GoToButton
            label="Go to hotel"
            onClick={() => goToRelatedRecord('/hotels', row.original.id)}
          />
        ),
      },
      { id: 'name', accessorFn: (r) => r.name, header: 'Hotel Name', cell: ({ row }) => row.original.name },
      { id: 'address', accessorFn: (r) => r.address, header: 'Address', cell: ({ row }) => row.original.address || '—' },
      { id: 'contactName', accessorFn: (r) => r.contactName, header: 'Contact Name', cell: ({ row }) => row.original.contactName || '—' },
      { id: 'contactPhone', accessorFn: (r) => r.contactPhone, header: 'Contact Phone', cell: ({ row }) => row.original.contactPhone || '—' },
      {
        id: 'contactEmail',
        accessorFn: (r) => r.contactEmail,
        header: 'Contact Email',
        cell: ({ row }) => (row.original.contactEmail ? <Link href={`mailto:${row.original.contactEmail}`}>{row.original.contactEmail}</Link> : '—'),
      },
    ],
    [goToRelatedRecord],
  );

  const contractColumns = useMemo<ColumnDef<ContractRow>[]>(
    () => [
      {
        id: 'actions',
        size: 56,
        header: '',
        enableSorting: false,
        enableColumnFilter: false,
        cell: ({ row }) => (
          <GoToButton
            label="Go to contract"
            onClick={() => goToRelatedRecord('/contracts', row.original.id)}
          />
        ),
      },
      { id: 'contractId', accessorFn: (r) => String(r.contractId), header: 'Contract Id', sortingFn: (a, b) => a.original.contractId - b.original.contractId, cell: ({ row }) => row.original.contractId },
      { id: 'version', accessorFn: (r) => r.version, header: 'Contract Version', cell: ({ row }) => row.original.version },
      { id: 'start', accessorFn: (r) => r.start, header: 'Start Date', cell: ({ row }) => row.original.start },
      { id: 'end', accessorFn: (r) => r.end, header: 'End Date', cell: ({ row }) => row.original.end },
      {
        id: 'status',
        accessorFn: (r) => r.status,
        header: 'Status',
        cell: ({ row }) => (
          <ContractAvailabilityPill availability={row.original.status as ContractAvailability} />
        ),
      },
    ],
    [goToRelatedRecord],
  );

  const assignContract = (contracts ?? []).find((c) => c.id === form.contractId)
    ?? (contracts ?? []).find((c) => c.lodgingRequestIds.includes(target.id));
  const assignHotel = (hotels ?? []).find((h) => h.id === (assignContract?.hotelId ?? form.hotelId));
  const otherRequests = (allRequests ?? []).filter((l) => assignContract && l.contractId === assignContract.id && l.id !== target.id);
  const roomRows = buildRoomAssignmentRows(form, assignContract, otherRequests, !!assignHotel && !!assignContract);
  const anyAssigned = roomRows.some((r) => r.mine > 0);
  const clientEditsDirty = JSON.stringify(clientEdits) !== JSON.stringify(clientEditsFrom(client));

  const submit = async () => {
    if (client && clientEditsDirty) {
      const dto: UpsertClient = {
        disasterResponseId: client.disasterResponseId, firstName: client.firstName, lastName: client.lastName, notes: client.notes,
        numberOfPeople: client.numberOfPeople, numberOfVehicles: client.numberOfVehicles, numberOfPets: client.numberOfPets,
        petTypes: client.petTypes, otherPetType: client.otherPetType, currentLocation: client.currentLocation,
        rcCareCaseNumber: client.rcCareCaseNumber, needsAdaRoom: client.needsAdaRoom, lengthOfStayDays: client.lengthOfStayDays,
        numberOfRooms: client.numberOfRooms, ...clientEdits,
      };
      try {
        await updateClient.mutateAsync({ id: client.id, dto });
      } catch {
        return;
      }
    }
    onSubmit(form);
  };

  const requiredMissing = (!isStaff && !form.clientId) || !form.requestId?.trim() || !form.requestorEmail.trim()
    || (roomCountRequired({ isStaff, requestId: form.requestId ?? '', actionType: form.actionType ?? 'New' }) && (form.numberOfRooms ?? 0) <= 0);

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>{isDraft ? 'New Lodging Request (not saved) ' : 'Lodging Request '}{target.requestId}</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {notice}
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            <TabList selectedValue={selectedTab} onTabSelect={(_, data) => setSelectedTab(data.value as LodgingRequestEditTab)}>
              <Tab value="general">General</Tab>
              {!isStaff && <Tab value="client">Client Info</Tab>}
              {!isStaff && <Tab value="supporting">Supporting Info</Tab>}
              <Tab value="contracts">{tabLabel('Contracts', contracts ? relatedContracts.length : undefined)}</Tab>
              <Tab value="hotel">{tabLabel('Hotels', hotels && contracts ? assignedHotels.length : undefined)}</Tab>
              {!isDraft && <Tab value="activity">Activity</Tab>}
            </TabList>

            {selectedTab === 'general' && (
              <LodgingRequestGeneralForm
                values={formValues}
                onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
                requestIdLink={form.requestId !== target.requestId ? { label: 'Reset Id', onClick: () => setForm((current) => ({ ...current, requestId: target.requestId })) } : null}
              />
            )}

            {selectedTab === 'client' && !isStaff && (
              <div className={styles.tabPanel}>
                {!client && <Caption1>Loading client...</Caption1>}
                {client && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                    <DataField label="Head of Household">{`${client.firstName} ${client.lastName}`}</DataField>
                    <DataField label="RC Care Case Number">{client.rcCareCaseNumber ?? ''}</DataField>
                    <DataField label="Nbr. Of People">{String(client.numberOfPeople)}</DataField>
                    <DataField label="Current Location">{client.currentLocation ?? ''}</DataField>
                    <DataField label="Nbr. Of Vehicles">{String(client.numberOfVehicles)}</DataField>
                    <DataField label="Needs ADA Room">{client.needsAdaRoom ? 'Yes' : 'No'}</DataField>
                    <DataField label="Nbr. Of Pets">{String(client.numberOfPets)}</DataField>
                    <DataField label="Type Of Pets">{[client.petTypes, client.otherPetType].filter(Boolean).join(', ')}</DataField>
                    <DataField label="Room Request Notes" span>
                      <div style={{ maxHeight: 80, overflowY: 'auto' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(client.notes) }} />
                    </DataField>
                  </div>
                )}
              </div>
            )}

            {selectedTab === 'supporting' && !isStaff && (
              <div className={styles.tabPanel}>
                {!client && <Caption1>Loading client...</Caption1>}
                {client && (
                  <>
                    {!anyAssigned && <Caption1>These fields can be edited once rooms have been assigned to a hotel below.</Caption1>}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, maxWidth: 900 }}>
                      <Field label="Check-In Date"><Input type="date" disabled={!anyAssigned} value={clientEdits.checkInDate ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, checkInDate: d.value || null })} /></Field>
                      <Field label="Check-Out Date"><Input type="date" disabled={!anyAssigned} value={clientEdits.checkOutDate ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, checkOutDate: d.value || null })} /></Field>
                      <Field label="Lock-Out Date"><Input type="date" disabled={!anyAssigned} value={clientEdits.lockoutDate ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, lockoutDate: d.value || null })} /></Field>
                      <Field label="Lock-Out Reason"><Input disabled={!anyAssigned} value={clientEdits.lockoutReason ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, lockoutReason: d.value || null })} /></Field>
                      <Field label="Room Nbr."><Input disabled={!anyAssigned} placeholder="Enter text" value={clientEdits.roomNumber ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, roomNumber: d.value || null })} /></Field>
                    </div>
                  </>
                )}
              </div>
            )}

            {selectedTab === 'contracts' && (
              <div className={styles.tabPanel}>
                <DataTable
                  data={relatedContracts}
                  columns={contractColumns}
                  getRowId={(r) => r.key}
                  initialSorting={[{ id: 'contractId', desc: false }]}
                  gridId="lodging-request-contracts" exportFileName={`lodging-request-${target.requestId}-contracts.csv`}
                />
                {relatedContracts.length === 0 && <Caption1>No contracts are assigned to this lodging request.</Caption1>}
                <Caption1>Total {relatedContracts.length}</Caption1>
              </div>
            )}

            {selectedTab === 'activity' && !isDraft && <ActivityTab type="lodging-request" id={target.id} />}

            {selectedTab === 'hotel' && (
              <div className={styles.tabPanel}>
                <DataTable
                  data={assignedHotels}
                  columns={hotelColumns}
                  getRowId={(r) => String(r.id)}
                  initialSorting={[{ id: 'name', desc: false }]}
                  gridId="lodging-request-hotels" exportFileName={`lodging-request-${target.requestId}-hotels.csv`}
                />
                {assignedHotels.length === 0 && <Caption1>No hotels are assigned to this lodging request.</Caption1>}
                <Caption1>Total {assignedHotels.length}</Caption1>
              </div>
            )}
            {!isStaff && (
              <div style={{ borderTop: '2px solid var(--colorBrandStroke1, #c8102e)', paddingTop: 8, marginBottom: 20 }}>
                <div style={{ background: 'var(--colorNeutralBackground5, #e6e9eb)', fontWeight: 600, padding: '6px 8px', marginBottom: 8 }}>Hotel</div>
                <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                  <strong>Name:</strong>
                  <span>{assignHotel?.name ?? 'No hotel selected — attach this request to a Contract first.'}</span>
                  {client && (
                    <Button
                      appearance="primary"
                      style={{ marginLeft: 'auto' }}
                      onClick={() => goToRelatedRecord('/clients', client.id)}
                    >
                      Go to Client
                    </Button>
                  )}
                </div>
                <RoomAssignmentGrid rows={roomRows} />
              </div>
            )}
          </DialogContent>
          <DialogActions>
            <div className={styles.footerInfo}>
              {!isDraft && <Caption1>Created: {target.createdBy} {new Date(target.createdAtUtc).toLocaleString()}</Caption1>}
              {!isDraft && <Caption1>Modified: {target.modifiedBy} {new Date(target.modifiedAtUtc).toLocaleString()}</Caption1>}
            </div>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Cancel</Button>
            </DialogTrigger>
            <Button appearance="primary" disabled={isSubmitting || updateClient.isPending || requiredMissing} onClick={submit}>
              Submit
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
