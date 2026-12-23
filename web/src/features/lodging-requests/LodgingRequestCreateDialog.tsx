import { useEffect, useState } from 'react';
import {
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  MessageBar,
  MessageBarBody,
  Tab,
  TabList,
  makeStyles,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { isRichTextEmpty } from '../../components/RichTextEditor';
import { roomCountRequired } from './amendments';
import { LodgingRequestGeneralForm, type LodgingRequestFormFields } from './LodgingRequestGeneralForm';
import { useNextRequestId } from './lodgingRequests.api';
import type { CreateLodgingRequest } from '../../api/types';

const useStyles = makeStyles({
  surface: { width: 'min(1400px, 96vw)', maxWidth: 'min(1400px, 96vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', minWidth: 0, overflowX: 'hidden' },
  footerInfo: { marginRight: 'auto', display: 'flex', flexDirection: 'column' },
});

type FormState = Omit<LodgingRequestFormFields, 'requestId'>;

function emptyForm(requestorEmail = '', requestorName = ''): FormState {
  return {
    isStaff: false,
    disasterResponseId: 0,
    clientId: null,
    requestorName,
    requestorEmail,
    requestDate: new Date().toISOString().slice(0, 10),
    actionType: 'New',
    status: 'New',
    // On the reservation report while the request is New; follows Status changes, but the user may override it.
    includeOnReservationReport: true,
    numberOfRooms: 0,
    lengthOfStayDays: 1,
    staffRoomsNeeded: 0,
    staffAdaRoomsNeeded: 0,
    staffConferenceRoomsNeeded: 0,
    staffRequestNumber: '',
    notes: '',
  };
}

interface LodgingRequestCreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: CreateLodgingRequest) => void;
}

export function LodgingRequestCreateDialog({ open, onOpenChange, isSubmitting, errorMessage, onSubmit }: LodgingRequestCreateDialogProps) {
  const styles = useStyles();
  const { user } = useAuth();
  // Requestor defaults to the signed-in user.
  const [form, setForm] = useState<FormState>(() => emptyForm(user.email, user.displayName));
  // null = the Request Id is auto-generated; a string = the user edited it and it stays as typed.
  const [requestIdOverride, setRequestIdOverride] = useState<string | null>(null);
  const [openedAt, setOpenedAt] = useState(() => new Date());

  // Resets only when the dialog opens; a change to the signed-in user's details while it is open must not wipe what was typed.
  useEffect(() => {
    if (open) {
      setForm(emptyForm(user.email, user.displayName));
      setRequestIdOverride(null);
      setOpenedAt(new Date());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // The id can be generated once the DR (and, for a client request, the client) is known.
  const readyForId = form.disasterResponseId > 0 && (form.isStaff || !!form.clientId);
  const { data: generatedId, refetch: regenerate } = useNextRequestId(form.disasterResponseId, form.isStaff ? null : form.clientId, open && readyForId, form.isStaff ? form.staffRequestNumber : undefined);

  const isEdited = requestIdOverride !== null;
  const requestId = isEdited ? requestIdOverride : readyForId ? generatedId ?? '' : '';

  const canSubmit =
    form.disasterResponseId > 0 &&
    form.requestorEmail.trim().length > 0 &&
    (form.isStaff || !!form.clientId) &&
    requestId.trim().length > 0 &&
    (!roomCountRequired({ isStaff: form.isStaff, requestId, actionType: form.actionType }) || form.numberOfRooms > 0) &&
    (!form.isStaff || form.staffRoomsNeeded > 0 || form.staffAdaRoomsNeeded > 0);

  const submit = () =>
    onSubmit({
      disasterResponseId: form.disasterResponseId,
      clientId: form.isStaff ? null : form.clientId,
      requestorName: form.requestorName.trim() || null,
      requestorEmail: form.requestorEmail.trim(),
      requestDate: form.requestDate,
      notes: isRichTextEmpty(form.notes) ? null : form.notes,
      numberOfPeople: 1,
      needsAdaRoom: false,
      lengthOfStayDays: form.actionType === 'Cancellation' ? 0 : form.lengthOfStayDays,
      staffRequestNumber: form.isStaff ? form.staffRequestNumber || null : null,
      staffRoomsNeeded: form.isStaff ? form.staffRoomsNeeded : 0,
      staffAdaRoomsNeeded: form.isStaff ? form.staffAdaRoomsNeeded : 0,
      staffConferenceRoomsNeeded: form.isStaff ? form.staffConferenceRoomsNeeded : 0,
      actionType: form.actionType,
      status: form.status,
      includeOnReservationReport: form.includeOnReservationReport,
      numberOfRooms: form.numberOfRooms,
      requestId: isEdited ? requestIdOverride.trim() : undefined,
    });

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>New Lodging Request</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            <TabList selectedValue="general">
              <Tab value="general">General</Tab>
            </TabList>

            <LodgingRequestGeneralForm
              values={{ ...form, requestId }}
              onChange={({ requestId: typedId, ...patch }) => {
                if (typedId !== undefined) setRequestIdOverride(typedId);
                // Changing the request type (Client/Staff) or the Disaster Response starts the id over: it is generated again.
                if (patch.disasterResponseId !== undefined && patch.disasterResponseId !== form.disasterResponseId) setRequestIdOverride(null);
                if (patch.isStaff !== undefined && patch.isStaff !== form.isStaff) setRequestIdOverride(null);
                if (Object.keys(patch).length > 0) setForm((current) => ({ ...current, ...patch }));
              }}
              requestIdLink={
                isEdited
                  ? {
                      label: 'Generate Id',
                      onClick: () => {
                        setRequestIdOverride(null);
                        if (readyForId) void regenerate();
                      },
                    }
                  : null
              }
            />
          </DialogContent>
          <DialogActions>
            <div className={styles.footerInfo}>
              <Caption1>Created: {openedAt.toLocaleString()} By: {user.displayName}</Caption1>
              <Caption1>Modified: {openedAt.toLocaleString()} By: {user.displayName}</Caption1>
            </div>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Cancel</Button>
            </DialogTrigger>
            <Button appearance="primary" disabled={!canSubmit || isSubmitting} onClick={submit}>
              Submit
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
