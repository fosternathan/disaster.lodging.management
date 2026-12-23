import type { LodgingRequest, ReservationType } from '../../api/types';

/**
 * A staff contract (Staff) holds staff Lodging Requests only (a staff request has no client); client requests belong on client
 * contracts. The API enforces the same rule when attaching, so this keeps the picker from offering requests it would reject.
 */
export function canAttachRequestToContract(reservationType: ReservationType, request: Pick<LodgingRequest, 'clientId'>): boolean {
  return reservationType !== 'Staff' || request.clientId == null;
}
