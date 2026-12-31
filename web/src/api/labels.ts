import type {
  ClientStatus,
  ContractAvailability,
  ContractStatus,
  DisasterResponse,
  DisasterResponseStatus,
} from './types';

export function formatDisasterResponse({ drNumber, fiscalYear, name }: Pick<DisasterResponse, 'drNumber' | 'fiscalYear' | 'name'>): string {
  return `${drNumber}-${fiscalYear} ${name}`;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  DirectBill: 'Direct Bill',
  CreditCard: 'Credit Card',
};

export const CANCELLATION_POLICY_LABELS: Record<string, string> = {
  Hours24: '24 hours',
  Hours48: '48 hours',
  Hours72: '72 hours',
  Hours73Plus: '73+ hours',
};

export const RESERVATION_TYPE_LABELS: Record<string, string> = {
  Client: 'Client',
  Ftap: 'FTAP',
  Staff: 'Staff',
  Oc: 'OC',
};

export const LODGING_REQUEST_STATUS_LABELS: Record<string, string> = {
  New: 'New',
  InProgress: 'In Progress',
  Completed: 'Completed',
  Cancelled: 'Cancelled',
  OnHold: 'On Hold',
  Validate: 'Validate',
};

export const LODGING_REQUEST_STATUS_COLORS: Record<string, 'success' | 'warning' | 'danger' | 'informative' | 'severe'> = {
  New: 'informative',
  InProgress: 'warning',
  Completed: 'success',
  Cancelled: 'danger',
  OnHold: 'severe',
  Validate: 'warning',
};

export const LODGING_REQUEST_ACTION_TYPE_COLORS: Record<string, 'brand' | 'success' | 'warning' | 'danger' | 'informative' | 'subtle'> = {
  New: 'brand',
  CheckIn: 'success',
  CheckOut: 'informative',
  Extension: 'warning',
  LockOut: 'danger',
  Modification: 'subtle',
  Cancellation: 'danger',
  RoomHotelMove: 'warning',
};

export const LODGING_REQUEST_ACTION_TYPE_LABELS: Record<string, string> = {
  New: 'New',
  CheckIn: 'Check In',
  CheckOut: 'Check Out',
  Extension: 'Extension',
  LockOut: 'Lock Out',
  Modification: 'Modification',
  Cancellation: 'Cancellation',
  RoomHotelMove: 'Room/Hotel Move',
};

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  New: 'New',
  Assigned: 'Assigned',
  CheckedIn: 'Checked In',
  CheckedOut: 'Checked Out',
  LockedOut: 'Locked Out',
};

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  Draft: 'Draft',
  Sent: 'Sent',
  Executed: 'Executed',
  Error: 'Error',
  Voided: 'Voided',
};

export const CONTRACT_AVAILABILITY_LABELS: Record<ContractAvailability, string> = {
  Active: 'Active',
  Inactive: 'Inactive',
  Archived: 'Archived',
};

export const DISASTER_RESPONSE_STATUS_LABELS: Record<DisasterResponseStatus, string> = {
  Open: 'Open',
  Closed: 'Closed',
};

// Pill (Badge) colors for every status / type shown in a grid. One place so a status looks the same on every screen.
export type PillColor = 'brand' | 'success' | 'warning' | 'danger' | 'informative' | 'severe' | 'subtle';

export const CLIENT_STATUS_COLORS: Record<ClientStatus, PillColor> = {
  New: 'informative',
  Assigned: 'warning',
  CheckedIn: 'success',
  CheckedOut: 'informative',
  LockedOut: 'danger',
};

export const CONTRACT_STATUS_COLORS: Record<ContractStatus, PillColor> = {
  Draft: 'subtle',
  Sent: 'warning',
  Executed: 'success',
  Error: 'danger',
  Voided: 'informative',
};

export const CONTRACT_AVAILABILITY_COLORS: Record<ContractAvailability, PillColor> = {
  Active: 'success',
  Inactive: 'informative',
  Archived: 'subtle',
};

export const DISASTER_RESPONSE_STATUS_COLORS: Record<DisasterResponseStatus, PillColor> = {
  Open: 'success',
  Closed: 'informative',
};

/** A contract version shown everywhere as "{contract id}-{version}" (e.g. 12-0 for the original, 12-1 for the first amendment). */
export function formatContractVersion(contractId: number, version: number): string {
  return `${contractId}-${version}`;
}

/** Signing tool document statuses (lower-case, as the API saves them) and how they read in the grid. */
const SIGNING_STATUS_LABELS: Record<string, string> = {
  uploaded: 'Uploaded',
  draft: 'Draft',
  sent: 'Sent',
  viewed: 'Viewed',
  signed: 'Signed',
  waiting_approval: 'Waiting approval',
  rejected: 'Rejected',
  approved: 'Approved',
  waiting_pay: 'Waiting payment',
  paid: 'Paid',
  completed: 'Completed',
  voided: 'Voided',
  declined: 'Declined',
  expired: 'Expired',
};

const SIGNING_STATUS_COLORS: Record<string, PillColor> = {
  draft: 'subtle',
  uploaded: 'subtle',
  sent: 'warning',
  viewed: 'warning',
  waiting_approval: 'warning',
  approved: 'brand',
  signed: 'brand',
  waiting_pay: 'warning',
  paid: 'brand',
  completed: 'success',
  rejected: 'danger',
  declined: 'danger',
  expired: 'danger',
  voided: 'informative',
};

/** Text for a saved signing status; an unknown one is shown as-is, with underscores as spaces. */
export function formatSigningStatus(status: string): string {
  return SIGNING_STATUS_LABELS[status] ?? status.replace(/_/g, ' ');
}

export function signingStatusColor(status: string): PillColor {
  return SIGNING_STATUS_COLORS[status] ?? 'informative';
}
