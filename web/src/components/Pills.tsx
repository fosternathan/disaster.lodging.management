import { Badge, makeStyles, mergeClasses, shorthands, tokens } from '@fluentui/react-components';
import {
  CLIENT_STATUS_COLORS,
  CLIENT_STATUS_LABELS,
  CONTRACT_AVAILABILITY_COLORS,
  CONTRACT_AVAILABILITY_LABELS,
  CONTRACT_STATUS_COLORS,
  CONTRACT_STATUS_LABELS,
  DISASTER_RESPONSE_STATUS_COLORS,
  DISASTER_RESPONSE_STATUS_LABELS,
  LODGING_REQUEST_ACTION_TYPE_COLORS,
  LODGING_REQUEST_ACTION_TYPE_LABELS,
  LODGING_REQUEST_STATUS_COLORS,
  LODGING_REQUEST_STATUS_LABELS,
  formatSigningStatus,
  signingStatusColor,
} from '../api/labels';
import type { PillColor } from '../api/labels';
import type {
  ClientStatus,
  ContractAvailability,
  ContractStatus,
  DisasterResponseStatus,
  LodgingRequestActionType,
  LodgingRequestStatus,
} from '../api/types';

/*
 * Statuses, availability and request types are always shown as pills: a light tinted background with a darker accent
 * border in the same color family. `label` lets a screen pass an admin-renamed lookup name; otherwise the built-in
 * label is used.
 */

const useStyles = makeStyles({
  brand: { ...shorthands.borderColor(tokens.colorBrandStroke1) },
  success: { ...shorthands.borderColor(tokens.colorPaletteGreenBorder2) },
  warning: { ...shorthands.borderColor(tokens.colorPaletteMarigoldBorder2) },
  danger: { ...shorthands.borderColor(tokens.colorPaletteRedBorder2) },
  severe: { ...shorthands.borderColor(tokens.colorPaletteDarkOrangeBorder2) },
  informative: { ...shorthands.borderColor(tokens.colorNeutralStroke1) },
  subtle: { ...shorthands.borderColor(tokens.colorNeutralStroke1) },
});

/** The one pill look: tinted (light) background plus a darker border in the pill's color. */
export function Pill({ color, icon, children }: { color: PillColor; icon?: React.ReactElement; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <Badge appearance="tint" color={color} icon={icon} className={mergeClasses(styles[color])}>
      {children}
    </Badge>
  );
}

export function ClientStatusPill({ status }: { status: ClientStatus }) {
  return <Pill color={CLIENT_STATUS_COLORS[status] ?? 'informative'}>{CLIENT_STATUS_LABELS[status] ?? status}</Pill>;
}

export function ContractStatusPill({ status }: { status: ContractStatus }) {
  return <Pill color={CONTRACT_STATUS_COLORS[status] ?? 'informative'}>{CONTRACT_STATUS_LABELS[status] ?? status}</Pill>;
}

export function ContractAvailabilityPill({ availability }: { availability: ContractAvailability }) {
  return (
    <Pill color={CONTRACT_AVAILABILITY_COLORS[availability] ?? 'informative'}>
      {CONTRACT_AVAILABILITY_LABELS[availability] ?? availability}
    </Pill>
  );
}

export function DisasterResponseStatusPill({ status }: { status: DisasterResponseStatus }) {
  return <Pill color={DISASTER_RESPONSE_STATUS_COLORS[status] ?? 'informative'}>{DISASTER_RESPONSE_STATUS_LABELS[status] ?? status}</Pill>;
}

export function LodgingRequestStatusPill({ status, label }: { status: LodgingRequestStatus; label?: string }) {
  return <Pill color={LODGING_REQUEST_STATUS_COLORS[status] ?? 'informative'}>{label ?? LODGING_REQUEST_STATUS_LABELS[status] ?? status}</Pill>;
}

export function LodgingRequestTypePill({ type, label }: { type: LodgingRequestActionType; label?: string }) {
  return (
    <Pill color={LODGING_REQUEST_ACTION_TYPE_COLORS[type] ?? 'informative'}>
      {label ?? LODGING_REQUEST_ACTION_TYPE_LABELS[type] ?? type}
    </Pill>
  );
}

/** The contract's signing document status; a dash when there is no document or it has not been checked yet. */
export function SigningStatusPill({ status }: { status?: string | null }) {
  if (!status) return <>—</>;
  return <Pill color={signingStatusColor(status)}>{formatSigningStatus(status)}</Pill>;
}

const CHANGE_TYPE_COLORS: Record<string, PillColor> = { Added: 'success', Modified: 'brand', Deleted: 'danger' };

/** What an audit log entry did: Added, Modified or Deleted. */
export function ChangeTypePill({ changeType }: { changeType: string }) {
  return <Pill color={CHANGE_TYPE_COLORS[changeType] ?? 'informative'}>{changeType}</Pill>;
}
