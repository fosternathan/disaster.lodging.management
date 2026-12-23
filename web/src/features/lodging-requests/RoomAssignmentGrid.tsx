import { Input } from '@fluentui/react-components';
import { CountInput } from '../../components/NumericInputs';
import type { Contract, LodgingRequest, UpdateLodgingRequest } from '../../api/types';

export type RoomAssignField =
  | 'numberAdaRoomsAssigned'
  | 'numberDoubleRoomsAssigned'
  | 'numberSingleRoomsAssigned'
  | 'numberConferenceRoomsAssigned';

export interface RoomAssignmentRow {
  label: string;
  field: RoomAssignField;
  /** Rooms of this type assigned to the request being edited. */
  mine: number;
  /** Most rooms of this type this request may be assigned: the contract total minus other requests. */
  max: number;
  /** Rooms of this type still free on the contract, after other requests and this one. */
  available: number;
  /** False when no hotel/contract is attached, so there is nothing to assign against. */
  enabled: boolean;
}

/** Builds the Assigned/Available rows for a request against its contract and the other requests on that contract. */
export function buildRoomAssignmentRows(
  form: UpdateLodgingRequest,
  contract: Contract | undefined,
  otherRequests: LodgingRequest[],
  hasHotelAndContract: boolean,
): RoomAssignmentRow[] {
  const types: { label: string; field: RoomAssignField; total: number }[] = [
    { label: 'ADA', field: 'numberAdaRoomsAssigned', total: contract?.adaRoomCount ?? 0 },
    { label: 'Double', field: 'numberDoubleRoomsAssigned', total: contract?.doubleRoomCount ?? 0 },
    { label: 'Single', field: 'numberSingleRoomsAssigned', total: contract?.singleRoomCount ?? 0 },
    { label: 'Conference', field: 'numberConferenceRoomsAssigned', total: contract?.conferenceRoomCount ?? 0 },
  ];
  return types.map((r) => {
    const used = otherRequests.reduce((s, l) => s + Math.max(0, l[r.field] ?? 0), 0);
    const mine = Math.max(0, form[r.field] ?? 0);
    const max = hasHotelAndContract ? Math.max(0, r.total - used) : 0;
    return {
      label: r.label,
      field: r.field,
      mine,
      max,
      available: Math.max(0, r.total - used - mine),
      enabled: hasHotelAndContract && r.total > 0,
    };
  });
}

/** The room assignment grid: headers above, Room Type on the left, then Assigned and Available. Editable only when onAssignedChange is given. */
export function RoomAssignmentGrid({ rows, onAssignedChange }: { rows: RoomAssignmentRow[]; onAssignedChange?: (field: RoomAssignField, value: number) => void }) {
  return (
    <div
      role="grid"
      aria-label="Room assignments"
      style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 200px) 120px 120px', gap: '8px 16px', alignItems: 'center', maxWidth: 480 }}
    >
      <div role="row" style={{ display: 'contents' }}>
        <div role="columnheader" style={{ fontWeight: 600 }}>Room Type</div>
        <div role="columnheader" style={{ fontWeight: 600 }}>Assigned</div>
        <div role="columnheader" style={{ fontWeight: 600 }}>Available</div>
      </div>
      {rows.map((r) => (
        <div role="row" key={r.field} style={{ display: 'contents' }}>
          <div role="rowheader" style={{ fontWeight: 600 }}>{r.label}</div>
          <div role="gridcell">
            {onAssignedChange ? (
              <CountInput
                ariaLabel={`${r.label} Rooms Assigned`}
                width={120}
                value={r.mine}
                // Never more than the rooms still free on the contract for this hotel.
                onChange={(v) => onAssignedChange(r.field, Math.min(v, r.max))}
              />
            ) : (
              <Input readOnly aria-label={`${r.label} Rooms Assigned`} style={{ width: 120 }} value={String(r.mine)} />
            )}
          </div>
          <div role="gridcell">{r.enabled ? r.available : 0}</div>
        </div>
      ))}
    </div>
  );
}
