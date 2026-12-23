import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { LODGING_REQUEST_ACTION_TYPE_LABELS, LODGING_REQUEST_STATUS_LABELS } from '../../api/labels';
import { LodgingRequestStatusPill } from '../../components/Pills';
import { sanitizeHtml } from '../../components/RichTextEditor';
import type { DrRequest } from './drRequests.api';

const useStyles = makeStyles({
  surface: { width: 'min(720px, 95vw)', maxWidth: 'min(720px, 95vw)' },
  grid: { display: 'grid', gridTemplateColumns: 'minmax(160px, 1fr) 2fr', gap: '6px 16px', margin: 0 },
  term: { color: tokens.colorNeutralForeground3, margin: 0 },
  def: { margin: 0, overflowWrap: 'anywhere' },
});

const yesNo = (v: boolean | null | undefined) => (v === null || v === undefined ? null : v ? 'Yes' : 'No');

/** Read-only view of one submission. DR users cannot edit a request once it has been created. */
export function DrRequestDetailsDialog({ request, onClose }: { request: DrRequest | null; onClose: () => void }) {
  const styles = useStyles();
  const i = request?.intake;
  const rows: [string, React.ReactNode][] = request
    ? [
        ['Status', <LodgingRequestStatusPill key="s" status={request.status} label={LODGING_REQUEST_STATUS_LABELS[request.status]} />],
        ['Disaster Response', request.disasterResponseName],
        ['Kind', request.isStaff ? 'Staff' : 'Client'],
        ['Type', LODGING_REQUEST_ACTION_TYPE_LABELS[request.actionType] ?? request.actionType],
        ['Head of Household', request.clientName],
        ['Responder name(s)', i?.responderNames],
        ['Group / Activity', i?.groupActivity],
        ['Effective date', request.requestDate],
        ['New work location', i?.newWorkLocation],
        ['Housed at / desired location', i?.desiredLocation],
        ['Current location', i?.currentLocation],
        ['Current room number', i?.currentRoomNumber],
        ['Event date', i?.eventDate],
        ['Lock out reason', i?.eventReason],
        ['Extension (days)', i?.extensionDays],
        ['Rooms', request.isStaff ? null : request.numberOfRooms],
        ['ADA room', request.isStaff ? null : yesNo(request.needsAdaRoom)],
        ['Length of stay (nights)', request.isStaff ? null : request.lengthOfStayDays || null],
        ['Why multiple rooms', i?.multiRoomReason],
        ['Supporting reason', i?.multiRoomSupportingReason],
        ['Nights / check-out date', i?.nightsOrCheckOut],
        ['Slept last night', i?.sleptLastNight],
        ['Night shift', yesNo(i?.nightShift)],
        ['Air travel', yesNo(i?.airTravel)],
        ['Airport', i?.airport],
        ['Flight departure', i?.flightDeparture],
        ['Assigned hotel', request.hotelName],
        ['Notes', request.notes ? <div key="n" dangerouslySetInnerHTML={{ __html: sanitizeHtml(request.notes) }} /> : null],
        ['Submitted by', i?.submitterName ? `${i.submitterName}${i.submitterPhone ? `, ${i.submitterPhone}` : ''}` : request.submittedBy],
        ['Submitted', new Date(request.submittedAtUtc).toLocaleString()],
      ]
    : [];

  return (
    <Dialog open={request !== null} onOpenChange={(_, d) => { if (!d.open) onClose(); }}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>{request?.requestId}</ThemedDialogTitle>
          <DialogContent>
            <dl className={styles.grid}>
              {rows
                .filter(([, v]) => v !== null && v !== undefined && v !== '')
                .map(([label, value]) => (
                  <div key={label} style={{ display: 'contents' }}>
                    <dt className={styles.term}>{label}</dt>
                    <dd className={styles.def}>{value}</dd>
                  </div>
                ))}
            </dl>
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Close</Button>
            </DialogTrigger>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
