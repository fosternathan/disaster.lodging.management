import { useEffect, useState } from 'react';
import { DataField } from '../../components/DataField';
import { Button, Caption1, Field, Input, Link, MessageBar, MessageBarBody, Tab, TabList } from '@fluentui/react-components';
import { ArrowLeftRegular } from '@fluentui/react-icons';
import { useHotels } from '../hotels/hotels.api';
import { useLodgingRequests, useUpdateLodgingRequest } from './lodgingRequests.api';
import { useContracts } from '../contracts/contracts.api';
import { useClients, useUpdateClient } from '../clients/clients.api';
import { useLookupCategory } from '../lookups/lookups.api';
import { LODGING_REQUEST_ACTION_TYPE_LABELS, LODGING_REQUEST_STATUS_LABELS } from '../../api/labels';
import { getErrorMessage } from '../../api/errors';
import { sanitizeHtml } from '../../components/RichTextEditor';
import { lodgingRequestToFormValues } from './LodgingRequestEditDialog';
import { buildRoomAssignmentRows, RoomAssignmentGrid, type RoomAssignField } from './RoomAssignmentGrid';
import type { Client, LodgingRequest, UpdateLodgingRequest, UpsertClient } from '../../api/types';

type Tab = 'general' | 'client' | 'supporting' | 'staff';
type ClientEdits = Pick<UpsertClient, 'checkInDate' | 'checkOutDate' | 'lockoutDate' | 'lockoutReason' | 'roomNumber'>;

const ROOM_FIELDS: RoomAssignField[] = ['numberAdaRoomsAssigned', 'numberDoubleRoomsAssigned', 'numberSingleRoomsAssigned', 'numberConferenceRoomsAssigned'];

const clientEditsFrom = (c?: Client): ClientEdits => ({
  checkInDate: c?.checkInDate ?? null,
  checkOutDate: c?.checkOutDate ?? null,
  lockoutDate: c?.lockoutDate ?? null,
  lockoutReason: c?.lockoutReason ?? null,
  roomNumber: c?.roomNumber ?? null,
});

interface LodgingRequestDetailsPanelProps {
  target: LodgingRequest;
  onClose: () => void;
}

/**
 * Lodging Request details shown inline on a Contract's Lodging Requests tab. For a client request the client's
 * dates, lock-out reason, room number and the assigned room counts are editable and saved together. A staff request
 * is entirely read-only and has no room assignment.
 */
export function LodgingRequestDetailsPanel({ target, onClose }: LodgingRequestDetailsPanelProps) {
  const requestTypeLabels = useLookupCategory('RequestType', LODGING_REQUEST_ACTION_TYPE_LABELS);
  const requestStatusLabels = useLookupCategory('LodgingRequestStatus', LODGING_REQUEST_STATUS_LABELS);
  const { data: hotels } = useHotels();
  const { data: contracts } = useContracts();
  const { data: clients } = useClients();
  const { data: allRequests } = useLodgingRequests();
  const updateClient = useUpdateClient();
  const updateRequest = useUpdateLodgingRequest();

  const isStaff = target.clientId == null;
  const client = clients?.find((c) => c.id === target.clientId);
  const [tab, setTab] = useState<Tab>('general');
  const [form, setForm] = useState<UpdateLodgingRequest>(lodgingRequestToFormValues(target));
  const [clientEdits, setClientEdits] = useState<ClientEdits>(clientEditsFrom(client));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(lodgingRequestToFormValues(target));
    setTab('general');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.id]);
  useEffect(() => {
    setClientEdits(clientEditsFrom(client));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id, client?.modifiedAtUtc]);

  const assignContract = (contracts ?? []).find((c) => c.id === form.contractId)
    ?? (contracts ?? []).find((c) => c.lodgingRequestIds.includes(target.id));
  const assignHotel = (hotels ?? []).find((h) => h.id === (assignContract?.hotelId ?? form.hotelId));
  const others = (allRequests ?? []).filter((l) => assignContract && l.contractId === assignContract.id && l.id !== target.id);
  const roomRows = buildRoomAssignmentRows(form, assignContract, others, !!assignHotel && !!assignContract);
  const anyAssigned = roomRows.some((r) => r.mine > 0);
  const clientEditsDirty = JSON.stringify(clientEdits) !== JSON.stringify(clientEditsFrom(client));
  const roomsDirty = ROOM_FIELDS.some((f) => (form[f] ?? 0) !== (target[f] ?? 0));
  const dirty = clientEditsDirty || roomsDirty;

  const save = async () => {
    setError(null);
    try {
      // Client edits first: if they fail nothing has been written yet, so a retry stays clean.
      if (client && clientEditsDirty) {
        await updateClient.mutateAsync({
          id: client.id,
          dto: {
            disasterResponseId: client.disasterResponseId, firstName: client.firstName, lastName: client.lastName, notes: client.notes,
            numberOfPeople: client.numberOfPeople, numberOfVehicles: client.numberOfVehicles, numberOfPets: client.numberOfPets,
            petTypes: client.petTypes, otherPetType: client.otherPetType, currentLocation: client.currentLocation,
            rcCareCaseNumber: client.rcCareCaseNumber, needsAdaRoom: client.needsAdaRoom, lengthOfStayDays: client.lengthOfStayDays,
            numberOfRooms: client.numberOfRooms, ...clientEdits,
          },
        });
      }
      if (roomsDirty) {
        await updateRequest.mutateAsync({ id: target.id, dto: form });
      }
      onClose();
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  const saving = updateClient.isPending || updateRequest.isPending;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Button appearance="subtle" icon={<ArrowLeftRegular />} onClick={onClose}>Back to Lodging Requests</Button>
        <strong>Lodging Request {target.requestId}</strong>
        {/* Cancel and Save sit up here so they are reachable without scrolling to the bottom of the section. */}
        <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
          <Button appearance="secondary" onClick={onClose}>{isStaff ? 'Close' : 'Cancel'}</Button>
          {!isStaff && <Button appearance="primary" disabled={saving || !dirty} onClick={save}>Save</Button>}
        </div>
      </div>
      {error && <MessageBar intent="error"><MessageBarBody>{error}</MessageBarBody></MessageBar>}

      <TabList selectedValue={tab} onTabSelect={(_, d) => setTab(d.value as Tab)}>
        <Tab value="general">General</Tab>
        {!isStaff && <Tab value="client">Client Info</Tab>}
        {!isStaff && <Tab value="supporting">Supporting Info</Tab>}
        {isStaff && <Tab value="staff">Staff Info</Tab>}
      </TabList>

      {tab === 'general' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
          <DataField label="Request Id">{target.requestId}</DataField>
          <DataField label="Status">{requestStatusLabels.labelFor(target.status)}</DataField>
          <DataField label="DRO">{target.disasterResponseName ?? ''}</DataField>
          <DataField label="Type">{requestTypeLabels.labelFor(target.actionType)}</DataField>
          <DataField label="Requested By">{target.clientDisplayName ?? target.staffRequestNumber ?? 'Staff'}</DataField>
          <DataField label="Nbr. Rooms">{String(target.numberOfRooms)}</DataField>
          <DataField label="Requestor">{target.requestorName ?? ''}</DataField>
          <DataField label="Requestor Email"><Link href={`mailto:${target.requestorEmail}`}>{target.requestorEmail}</Link></DataField>
          <DataField label="Length of Stay">{target.actionType === 'Cancellation' ? '' : String(target.lengthOfStayDays)}</DataField>
          <DataField label="Client Type">{isStaff ? 'Staff' : 'Client'}</DataField>
          <DataField label="Notes" span>
            <div style={{ maxHeight: 80, overflowY: 'auto' }} dangerouslySetInnerHTML={{ __html: sanitizeHtml(target.notes) }} />
          </DataField>
        </div>
      )}

      {tab === 'client' && !isStaff && (
        <>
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
        </>
      )}

      {tab === 'supporting' && !isStaff && (
        <>
          {!client && <Caption1>Loading client...</Caption1>}
          {client && (
            <>
              {!anyAssigned && <Caption1>These fields can be edited once rooms have been assigned below.</Caption1>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, maxWidth: 900 }}>
                <Field label="Check-In Date"><Input type="date" disabled={!anyAssigned} value={clientEdits.checkInDate ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, checkInDate: d.value || null })} /></Field>
                <Field label="Check-Out Date"><Input type="date" disabled={!anyAssigned} value={clientEdits.checkOutDate ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, checkOutDate: d.value || null })} /></Field>
                <Field label="Lock-Out Date"><Input type="date" disabled={!anyAssigned} value={clientEdits.lockoutDate ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, lockoutDate: d.value || null })} /></Field>
                <Field label="Lock-Out Reason"><Input disabled={!anyAssigned} value={clientEdits.lockoutReason ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, lockoutReason: d.value || null })} /></Field>
                <Field label="Room Nbr."><Input disabled={!anyAssigned} placeholder="Enter text" value={clientEdits.roomNumber ?? ''} onChange={(_, d) => setClientEdits({ ...clientEdits, roomNumber: d.value || null })} /></Field>
              </div>
            </>
          )}
        </>
      )}

      {tab === 'staff' && isStaff && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, maxWidth: 600 }}>
          <DataField label="Rooms Needed">{String(target.staffRoomsNeeded)}</DataField>
          <DataField label="ADA Rooms Needed">{String(target.staffAdaRoomsNeeded)}</DataField>
          <DataField label="Conference Rooms Needed">{String(target.staffConferenceRoomsNeeded ?? 0)}</DataField>
        </div>
      )}

      {!isStaff && (
        <div style={{ borderTop: '2px solid var(--colorBrandStroke1, #c8102e)', paddingTop: 8, marginBottom: 12 }}>
          <div style={{ background: 'var(--colorNeutralBackground5, #e6e9eb)', fontWeight: 600, padding: '6px 8px', marginBottom: 8 }}>Hotel</div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
            <strong>Name:</strong>
            <span>{assignHotel?.name ?? 'No hotel selected — save the Contract with this request first.'}</span>
          </div>
          <RoomAssignmentGrid rows={roomRows} onAssignedChange={(field, value) => setForm((current) => ({ ...current, [field]: value }))} />
        </div>
      )}

    </div>
  );
}
