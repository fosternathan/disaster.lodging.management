import type { LodgingRequest } from '../../api/types';
import { addNights } from '../../utils/stayDates';

/**
 * A request can be cancelled or extended any number of times. Its "-A{n}" amendments record the rooms given up:
 * every Cancellation, and the Extensions made by Cancel / Extend (those are left off the reservation report).
 * Mirrors RequestAmendments in the API.
 */
const SUFFIX = /-A\d+$/;

export const isAmendmentId = (requestId: string) => SUFFIX.test(requestId);

export const isStaffRequest = (r: LodgingRequest) => !!r.staffRequestNumber
  || (r.clientId == null && r.staffRoomsNeeded + r.staffAdaRoomsNeeded + (r.staffConferenceRoomsNeeded ?? 0) > 0);

export function amendmentState(request: LodgingRequest, all: LodgingRequest[]) {
  const baseId = (request.requestId ?? '').replace(SUFFIX, '');
  const base = all.find((r) => r.disasterResponseId === request.disasterResponseId && r.requestId === baseId) ?? request;
  const amendments = all.filter((r) => r.disasterResponseId === base.disasterResponseId && r.id !== base.id
    && SUFFIX.test(r.requestId ?? '') && r.requestId.replace(SUFFIX, '') === base.requestId);
  const given = amendments.filter((r) => r.status !== 'Cancelled'
    && (r.actionType === 'Cancellation' || (r.actionType === 'Extension' && !r.includeOnReservationReport)));
  const isStaff = isStaffRequest(base);
  const left = (onRequest: number, field: (r: LodgingRequest) => number) =>
    Math.max(0, onRequest - given.reduce((sum, r) => sum + field(r), 0));
  // Staff and client requests both count rooms. A staff request with no Nbr. Rooms is capped by the beds it asked for.
  const roomsAsked = isStaff && !(base.numberOfRooms > 0) ? base.staffRoomsNeeded + base.staffAdaRoomsNeeded : base.numberOfRooms;
  const rooms = left(roomsAsked, (r) => r.numberOfRooms);
  const conferenceRooms = isStaff ? left(base.staffConferenceRoomsNeeded ?? 0, (r) => r.staffConferenceRoomsNeeded ?? 0) : 0;
  // The latest end date of the request and its extensions ('' when none is known).
  const currentEnd = [base, ...amendments.filter((r) => r.actionType === 'Extension' && r.status !== 'Cancelled')]
    .map((r) => addNights((r.requestDate ?? '').slice(0, 10), r.lengthOfStayDays ?? 0))
    .sort()
    .pop() ?? '';
  return { base, currentEnd, isStaff, rooms, conferenceRooms };
}

/** Whether Nbr. Rooms must be greater than 0 before saving: any New request (client or staff), or a staff cancel / extend. */
export function roomCountRequired(values: { isStaff: boolean; requestId: string; actionType: string }): boolean {
  return values.actionType === 'New' || (values.isStaff && isAmendmentId(values.requestId));
}
