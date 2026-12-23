import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Field,
  Input,
  Link,
  MessageBar,
  MessageBarBody,
  Option,
  Radio,
  RadioGroup,
  Text,
  Textarea,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import axios from 'axios';
import { DataField } from '../../components/DataField';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useAuth } from '../../auth/AuthContext';
import { useStayDates } from '../../utils/stayDates';
import { useDrSelection } from './drSelection';
import { useDrClients, useDrDisasterResponses, useSubmitDrRequest, type DrRequestIntake } from './drRequests.api';
import {
  CLIENT_REQUEST_TYPES,
  MULTI_ROOM_REASONS,
  NEW_CLIENT_OPTION,
  WIZARD_STEPS,
  emptyFormState,
  missingFieldsByStep,
  toSubmitRequest,
  type DrRequestFormState,
  type WizardStep,
} from './drRequestForm';
import type { LodgingRequestActionType } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';

const useStyles = makeStyles({
  surface: { width: 'min(820px, 95vw)', maxWidth: 'min(820px, 95vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '16px', minWidth: 0 },
  row: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '16px',
    alignItems: 'start',
    '@media (max-width: 600px)': { gridTemplateColumns: '1fr' },
  },
  field: { minWidth: 0, '& .fui-Combobox, & .fui-Input': { minWidth: 0, width: '100%', boxSizing: 'border-box' } },
  steps: { display: 'flex', gap: '8px', flexWrap: 'wrap', listStyle: 'none', margin: 0, padding: 0 },
  step: {
    display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 0', minWidth: '120px', padding: '6px 0',
    color: tokens.colorNeutralForeground3, borderBottom: `3px solid ${tokens.colorNeutralStroke2}`,
  },
  stepCurrent: { borderBottomColor: tokens.colorBrandStroke1, color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },
  stepDone: { borderBottomColor: tokens.colorPaletteGreenBorder2 },
  stepNumber: {
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%',
    border: `1px solid ${tokens.colorNeutralStroke1}`, fontSize: tokens.fontSizeBase200, flexShrink: 0,
  },
  stepNumberCurrent: { background: tokens.colorBrandBackground, color: tokens.colorNeutralForegroundOnBrand, border: `1px solid ${tokens.colorBrandBackground}` },
  stepNumberDone: { background: tokens.colorPaletteGreenBackground3, color: tokens.colorNeutralForegroundOnBrand, border: `1px solid ${tokens.colorPaletteGreenBackground3}` },
  summary: {
    display: 'grid', gridTemplateColumns: 'minmax(140px, max-content) 1fr', gap: '6px 16px', margin: 0, padding: '12px 16px',
    background: tokens.colorNeutralBackground2, borderRadius: tokens.borderRadiusMedium,
    '& dt': { color: tokens.colorNeutralForeground3 }, '& dd': { margin: 0, overflowWrap: 'anywhere' },
  },
});

const STEP_LABELS: Record<WizardStep, string> = { request: 'Request', who: 'Who', details: 'Details', review: 'Review' };

interface DrRequestFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The in-app replacement for the NCS Lodging Request form (clients) and the DRO Lodging Change form (staff). */
export function DrRequestFormDialog({ open, onOpenChange }: DrRequestFormDialogProps) {
  const styles = useStyles();
  const { user } = useAuth();
  const { data: disasterResponses } = useDrDisasterResponses();
  const selection = useDrSelection();
  // Start on the Disaster Response picked in the header.
  useEffect(() => {
    if (open && selection?.selectedId) setForm((f) => (f.disasterResponseId ? f : { ...f, disasterResponseId: selection.selectedId }));
  }, [open, selection?.selectedId]);
  const submit = useSubmitDrRequest();
  const [form, setForm] = useState<DrRequestFormState>(() => emptyFormState(user.displayName));
  const [showMissing, setShowMissing] = useState(false);
  // Set once the user edits anything on the current step: from then on its missing required fields are flagged live.
  const [editedThisStep, setEditedThisStep] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setForm(emptyFormState(user.displayName));
      stay.reset();
      setShowMissing(false);
      setEditedThisStep(false);
      setStepIndex(0);
      submit.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const patch = (p: Partial<DrRequestFormState>) => { setEditedThisStep(true); setForm((f) => ({ ...f, ...p })); };
  const patchIntake = (p: Partial<DrRequestIntake>) => { setEditedThisStep(true); setForm((f) => ({ ...f, intake: { ...f.intake, ...p } })); };
  const patchClient = (p: Partial<DrRequestFormState['newClient']>) => { setEditedThisStep(true); setForm((f) => ({ ...f, newClient: { ...f.newClient, ...p } })); };
  const stay = useStayDates(form.requestDate, form.lengthOfStayDays, ({ startDate, nights }) =>
    patch({ ...(startDate !== undefined ? { requestDate: startDate } : {}), ...(nights !== undefined ? { lengthOfStayDays: nights } : {}) }),
  );

  // Only DRs that accept this kind of request are offered.
  const drOptions = useMemo(
    () => (disasterResponses ?? []).filter((d) => (form.isStaff ? d.allowStaffRequests : d.allowClientRequests)),
    [disasterResponses, form.isStaff],
  );
  const selectedDr = drOptions.find((d) => d.id === form.disasterResponseId);
  const staffAvailable = (disasterResponses ?? []).some((d) => d.allowStaffRequests);
  const clientAvailable = (disasterResponses ?? []).some((d) => d.allowClientRequests);

  const { data: clients } = useDrClients(!form.isStaff ? (form.disasterResponseId ?? undefined) : undefined);
  const selectedClient = clients?.find((c) => String(c.id) === form.clientChoice);
  const missingByStep = missingFieldsByStep(form);
  const step = WIZARD_STEPS[stepIndex];
  const missing = missingByStep[step];
  const isLast = stepIndex === WIZARD_STEPS.length - 1;
  const i = form.intake;

  const errorMessage = submit.isError
    ? axios.isAxiosError(submit.error) && typeof submit.error.response?.data === 'string'
      ? submit.error.response.data
      : 'The request could not be submitted. Please try again.'
    : null;

  const goTo = (index: number) => {
    setShowMissing(false);
    setEditedThisStep(false);
    setStepIndex(index);
  };

  const onNext = () => {
    if (missing.length > 0) {
      setShowMissing(true);
      return;
    }
    goTo(stepIndex + 1);
  };

  const onSubmit = () => {
    // Anything left blank on an earlier step (e.g. after changing the request type) sends the user back to it.
    const firstIncomplete = WIZARD_STEPS.findIndex((s) => missingByStep[s].length > 0);
    if (firstIncomplete >= 0) {
      setShowMissing(true);
      setStepIndex(firstIncomplete);
      return;
    }
    submit.mutate(toSubmitRequest(form), { onSuccess: () => onOpenChange(false) });
  };

  // A missing required field is flagged once the user has edited this step (live) or tried to move on (showMissing).
  const bad = (label: string) => (missing.includes(label) && (showMissing || editedThisStep) ? 'error' : 'none');
  const text = (label: string, value: string | null, onChange: (v: string) => void, opts: { required?: boolean; hint?: string; type?: 'date' } = {}) => (
    <Field label={label} required={opts.required} hint={opts.hint} className={styles.field} validationState={opts.required ? bad(label) : 'none'}>
      <Input type={opts.type} value={value ?? ''} onChange={(_, d) => onChange(d.value)} />
    </Field>
  );
  const yesNo = (label: string, value: boolean | null, onChange: (v: boolean) => void) => (
    <Field label={label} required className={styles.field} validationState={bad(label)}>
      <RadioGroup layout="horizontal" value={value === null ? '' : value ? 'yes' : 'no'} onChange={(_, d) => onChange(d.value === 'yes')}>
        <Radio value="yes" label="Yes" />
        <Radio value="no" label="No" />
      </RadioGroup>
    </Field>
  );

  const type = form.actionType;
  const clientWho = (
    <>
      <Field label="Head of Household" required className={styles.field} validationState={bad('Head of Household')}>
        <Dropdown
          placeholder={form.disasterResponseId ? 'Select a client or add a new one' : 'Select a Disaster Response first'}
          disabled={!form.disasterResponseId}
          value={form.clientChoice === NEW_CLIENT_OPTION ? '+ Add a new Head of Household' : selectedClient ? `${selectedClient.lastName}, ${selectedClient.firstName}` : ''}
          selectedOptions={form.clientChoice ? [form.clientChoice] : []}
          onOptionSelect={(_, d) => patch({ clientChoice: d.optionValue ?? '' })}
        >
          <Option value={NEW_CLIENT_OPTION} text="+ Add a new Head of Household">+ Add a new Head of Household</Option>
          {(clients ?? []).map((c) => (
            <Option key={c.id} value={String(c.id)} text={`${c.lastName}, ${c.firstName}`}>{c.lastName}, {c.firstName}</Option>
          ))}
        </Dropdown>
      </Field>

      {form.clientChoice === NEW_CLIENT_OPTION && (
        <>
          <div className={styles.row}>
            <Field label="Head of Household first name" required hint="Should match the primary client in RC Care/SCIA" className={styles.field} validationState={bad('First name')}>
              <Input value={form.newClient.firstName} onChange={(_, d) => patchClient({ firstName: d.value })} />
            </Field>
            <Field label="Head of Household last name" required className={styles.field} validationState={bad('Last name')}>
              <Input value={form.newClient.lastName} onChange={(_, d) => patchClient({ lastName: d.value })} />
            </Field>
          </div>
          <div className={styles.row}>
            {text('Client RC Care case number', form.newClient.rcCareCaseNumber, (v) => patchClient({ rcCareCaseNumber: v }), { hint: 'If known' })}
            <Field label="Number of people in household" className={styles.field}>
              <Input type="number" min={1} value={String(form.newClient.numberOfPeople)} onChange={(_, d) => patchClient({ numberOfPeople: Number(d.value) || 0 })} />
            </Field>
            <Field label="Number of pets" className={styles.field}>
              <Input type="number" min={0} value={String(form.newClient.numberOfPets)} onChange={(_, d) => patchClient({ numberOfPets: Number(d.value) || 0 })} />
            </Field>
            {form.newClient.numberOfPets > 0 && text('Pet type(s)', form.newClient.petTypes, (v) => patchClient({ petTypes: v }), { hint: 'e.g. Dog, Cat' })}
            <Field label="Number of cars" className={styles.field}>
              <Input type="number" min={0} value={String(form.newClient.numberOfVehicles)} onChange={(_, d) => patchClient({ numberOfVehicles: Number(d.value) || 0 })} />
            </Field>
          </div>
        </>
      )}
    </>
  );

  const clientDetails = (
    <>
      <Field label="Request type" className={styles.field}>
        <Dropdown
          value={CLIENT_REQUEST_TYPES.find((t) => t.value === type)?.label ?? ''}
          selectedOptions={[type]}
          onOptionSelect={(_, d) => patch({ actionType: d.optionValue as LodgingRequestActionType })}
        >
          {CLIENT_REQUEST_TYPES.map((t) => <Option key={t.value} value={t.value} text={t.label}>{t.label}</Option>)}
        </Dropdown>
      </Field>

      {(type === 'New' || type === 'RoomHotelMove') && (
        <>
          <div className={styles.row}>
            {text('Where should the client be housed', i.desiredLocation, (v) => patchIntake({ desiredLocation: v }), { required: true, hint: 'City, State or existing NCS location' })}
            {text('Lodging start date', form.requestDate, stay.setStartDate, { required: true, type: 'date' })}
            <Field label="Lodging end date" hint="May skip if unknown" className={styles.field} validationState={stay.error ? 'error' : 'none'} validationMessage={stay.error}>
              <Input type="date" value={stay.endDate} onChange={(_, d) => stay.setEndDate(d.value)} />
            </Field>
            {(type === 'RoomHotelMove' || form.clientChoice === NEW_CLIENT_OPTION) && text('Where is the client staying now', i.currentLocation, (v) => patchIntake({ currentLocation: v }), { hint: 'Leave blank for a new NCS client' })}
            <Field label="Length of stay (nights)" hint="May skip if unknown" className={styles.field}>
              <Input type="number" min={0} value={String(form.lengthOfStayDays)} onChange={(_, d) => stay.setNights(Number(d.value) || 0)} />
            </Field>
            <Field label="Number of rooms" hint="Guideline: 2 adult clients per room" className={styles.field}>
              <Input type="number" min={1} value={String(form.numberOfRooms)} onChange={(_, d) => patch({ numberOfRooms: Number(d.value) || 1 })} />
            </Field>
            <Field label="ADA room" className={styles.field}>
              <Checkbox label="Client needs an ADA room" checked={form.needsAdaRoom} onChange={(_, d) => patch({ needsAdaRoom: d.checked === true })} />
            </Field>
          </div>
          {type === 'New' && form.numberOfRooms > 1 && (
            <div className={styles.row}>
              <Field label="Why are multiple rooms needed?" required className={styles.field} validationState={bad('Why multiple rooms')}>
                <Dropdown
                  value={i.multiRoomReason ?? ''}
                  selectedOptions={i.multiRoomReason ? [i.multiRoomReason] : []}
                  onOptionSelect={(_, d) => patchIntake({ multiRoomReason: d.optionValue ?? null, multiRoomSupportingReason: null })}
                >
                  {Object.keys(MULTI_ROOM_REASONS).map((r) => <Option key={r} value={r}>{r}</Option>)}
                </Dropdown>
              </Field>
              {i.multiRoomReason && (
                <Field label="Supporting reason" required className={styles.field} validationState={bad('Supporting reason')}>
                  <Dropdown
                    value={i.multiRoomSupportingReason ?? ''}
                    selectedOptions={i.multiRoomSupportingReason ? [i.multiRoomSupportingReason] : []}
                    onOptionSelect={(_, d) => patchIntake({ multiRoomSupportingReason: d.optionValue ?? null })}
                  >
                    {(MULTI_ROOM_REASONS[i.multiRoomReason] ?? []).map((r) => <Option key={r} value={r}>{r}</Option>)}
                  </Dropdown>
                </Field>
              )}
            </div>
          )}
        </>
      )}

      {type === 'Extension' && (
        <div className={styles.row}>
          {text('Current location', i.currentLocation, (v) => patchIntake({ currentLocation: v }), { required: true })}
          {text('Current room number', i.currentRoomNumber, (v) => patchIntake({ currentRoomNumber: v }), { required: true })}
          <Field label="How long to extend (days)" required className={styles.field} validationState={bad('How long to extend')}>
            <Dropdown
              value={i.extensionDays ? `${i.extensionDays} days` : ''}
              selectedOptions={i.extensionDays ? [String(i.extensionDays)] : []}
              onOptionSelect={(_, d) => patchIntake({ extensionDays: Number(d.optionValue) })}
            >
              {[7, 14, 30, 60, 90].map((n) => <Option key={n} value={String(n)} text={`${n} days`}>{n} days</Option>)}
            </Dropdown>
          </Field>
        </div>
      )}

      {type === 'LockOut' && (
        <div className={styles.row}>
          {text('Lock out date', i.eventDate, (v) => patchIntake({ eventDate: v }), { required: true, type: 'date' })}
          {text('Lock out reason', i.eventReason, (v) => patchIntake({ eventReason: v }), { required: true })}
        </div>
      )}

      {type === 'CheckOut' && (
        <div className={styles.row}>
          {text('Check out date', i.eventDate, (v) => patchIntake({ eventDate: v }), { required: true, type: 'date' })}
          {text('Current location', i.currentLocation, (v) => patchIntake({ currentLocation: v }), { required: true })}
          {text('Current room number', i.currentRoomNumber, (v) => patchIntake({ currentRoomNumber: v }), { required: true })}
        </div>
      )}
    </>
  );

  const staffWho = (
    <>
      <Field
        label="Responder name(s)"
        required
        hint="List each responder on their own line or separate with commas, up to 14 names"
        className={styles.field}
        validationState={bad('Responder name(s)')}
      >
        <Textarea value={i.responderNames ?? ''} maxLength={255} onChange={(_, d) => patchIntake({ responderNames: d.value })} />
      </Field>
      {text('Group / Activity', i.groupActivity, (v) => patchIntake({ groupActivity: v }), { required: true, hint: 'e.g. MC/SH, IP/DA, IDC/DHS' })}
    </>
  );

  const staffDetails = (
    <>
      <div className={styles.row}>
        {text('New Work Location', i.newWorkLocation, (v) => patchIntake({ newWorkLocation: v }), { required: true })}
        {text('New Lodging Start Date', form.requestDate, (v) => patch({ requestDate: v }), { required: true, type: 'date' })}
        {text('How many nights, or Check-Out date', i.nightsOrCheckOut, (v) => patchIntake({ nightsOrCheckOut: v }), { hint: 'Leave blank if open-ended or unknown' })}
        {text('Where did the responder(s) sleep last night?', i.sleptLastNight, (v) => patchIntake({ sleptLastNight: v }), { hint: 'City, Hotel Name (and Room # if known)' })}
        <Field label="Number of conference rooms" hint="Leave at 0 if none are needed" className={styles.field}>
          <Input type="number" min={0} max={100} value={String(form.staffConferenceRoomsNeeded)} onChange={(_, d) => patch({ staffConferenceRoomsNeeded: Math.max(0, Math.trunc(Number(d.value) || 0)) })} />
        </Field>
        {yesNo('Night shift', i.nightShift, (v) => patchIntake({ nightShift: v }))}
        {yesNo('Air travel', i.airTravel, (v) => patchIntake({ airTravel: v }))}
      </div>
      {i.airTravel && (
        <div className={styles.row}>
          {text('Airport the responder is flying from', i.airport, (v) => patchIntake({ airport: v }), { hint: 'If known' })}
          {text('Flight departure', i.flightDeparture, (v) => patchIntake({ flightDeparture: v }), { hint: 'If known, e.g. 3/30/26 at 7 a.m.' })}
        </div>
      )}
    </>
  );

  const clientLabel = form.clientChoice === NEW_CLIENT_OPTION
    ? `${form.newClient.firstName} ${form.newClient.lastName} (new)`.trim()
    : selectedClient ? `${selectedClient.lastName}, ${selectedClient.firstName}` : '';
  const typeLabel = form.isStaff ? 'Staff lodging change' : (CLIENT_REQUEST_TYPES.find((t) => t.value === type)?.label ?? '');
  const summaryRows = ([
    ['Request for', form.isStaff ? 'Staff / responders' : 'A client'],
    ['Disaster Response', selectedDr ? `${selectedDr.droNumber} — ${selectedDr.name}` : ''],
    ...(form.isStaff
      ? ([
          ['Responder(s)', i.responderNames],
          ['Group / Activity', i.groupActivity],
          ['New work location', i.newWorkLocation],
          ['Lodging start date', form.requestDate],
          ['Nights / check-out', i.nightsOrCheckOut],
          ['Conference rooms', form.staffConferenceRoomsNeeded ? String(form.staffConferenceRoomsNeeded) : ''],
          ['Night shift', i.nightShift === null ? '' : i.nightShift ? 'Yes' : 'No'],
          ['Air travel', i.airTravel === null ? '' : i.airTravel ? 'Yes' : 'No'],
        ] as [string, string | null | undefined][])
      : ([
          ['Head of Household', clientLabel],
          ['Request type', typeLabel],
          ['Housed at', i.desiredLocation],
          ['Currently at', i.currentLocation],
          ['Current room', i.currentRoomNumber],
          ['Lodging start date', type === 'New' || type === 'RoomHotelMove' ? form.requestDate : ''],
          ['Lodging end date', type === 'New' || type === 'RoomHotelMove' ? stay.endDate : ''],
          ['Length of stay (nights)', (type === 'New' || type === 'RoomHotelMove') && form.lengthOfStayDays ? String(form.lengthOfStayDays) : ''],
          ['Event date', i.eventDate],
          ['Extend by', i.extensionDays ? `${i.extensionDays} days` : ''],
          ['Rooms', type === 'New' || type === 'RoomHotelMove' ? String(form.numberOfRooms) : ''],
        ] as [string, string | null | undefined][])),
  ] as [string, string | null | undefined][]).filter(([, v]) => v && v.trim().length > 0);

  return (
    <Dialog open={open} onOpenChange={(_, d) => onOpenChange(d.open)}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>New Lodging Request</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            <ol className={styles.steps} aria-label="Progress">
              {WIZARD_STEPS.map((s, n) => (
                <li
                  key={s}
                  aria-current={n === stepIndex ? 'step' : undefined}
                  className={mergeClasses(styles.step, n === stepIndex && styles.stepCurrent, n < stepIndex && styles.stepDone)}
                >
                  <span className={mergeClasses(styles.stepNumber, n === stepIndex && styles.stepNumberCurrent, n < stepIndex && styles.stepNumberDone)}>
                    {n < stepIndex ? '✓' : n + 1}
                  </span>
                  {STEP_LABELS[s]}
                </li>
              ))}
            </ol>

            {errorMessage && <MessageBar intent="error"><MessageBarBody>{errorMessage}</MessageBarBody></MessageBar>}
            {showMissing && missing.length > 0 && (
              <MessageBar intent="warning"><MessageBarBody>Please complete: {missing.join(', ')}.</MessageBarBody></MessageBar>
            )}
            {disasterResponses && !staffAvailable && !clientAvailable && (
              <MessageBar intent="info"><MessageBarBody>None of your Disaster Responses are accepting requests right now.</MessageBarBody></MessageBar>
            )}

            {step === 'request' && (<>
            <Text weight="semibold">What is this request for?</Text>
            <Field label="This request is for" className={styles.field}>
              <RadioGroup
                layout="horizontal"
                value={form.isStaff ? 'staff' : 'client'}
                onChange={(_, d) => patch({ isStaff: d.value === 'staff', disasterResponseId: null, clientChoice: '' })}
              >
                <Radio value="client" label="A client" disabled={!clientAvailable} />
                <Radio value="staff" label="Staff / responders" disabled={!staffAvailable} />
              </RadioGroup>
            </Field>

            <Field label="Disaster Response" required className={styles.field} validationState={bad('Disaster Response')}>
              <Dropdown
                placeholder="Select your Disaster Response"
                value={selectedDr ? `${selectedDr.droNumber} — ${selectedDr.name}` : ''}
                selectedOptions={form.disasterResponseId ? [String(form.disasterResponseId)] : []}
                onOptionSelect={(_, d) => patch({ disasterResponseId: Number(d.optionValue), clientChoice: '' })}
              >
                {drOptions.map((d) => (
                  <Option key={d.id} value={String(d.id)} text={`${d.droNumber} — ${d.name}`}>{d.droNumber} — {d.name}</Option>
                ))}
              </Dropdown>
            </Field>
            {drOptions.length === 0 && disasterResponses && (
              <Text size={200}>
                No Disaster Response of yours accepts {form.isStaff ? 'Staff' : 'Client'} requests. Contact the virtual lodging team if this looks wrong.
              </Text>
            )}
            </>)}

            {step === 'who' && (<>
              <Text weight="semibold">{form.isStaff ? 'Which responders need lodging?' : 'Which client is this for?'}</Text>
              {form.isStaff ? staffWho : clientWho}
            </>)}

            {step === 'details' && (<>
              <Text weight="semibold">{form.isStaff ? 'Where and when?' : 'What does the client need?'}</Text>
              {form.isStaff ? staffDetails : clientDetails}
            </>)}

            {step === 'review' && (<>
              <Text weight="semibold">Review and submit</Text>
              <dl className={styles.summary}>
                {summaryRows.map(([label, value]) => (
                  <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>
                ))}
              </dl>
              <Field label="Notes" hint="Special needs, requests, or further explanation" className={styles.field}>
                <Textarea value={form.notes} onChange={(_, d) => patch({ notes: d.value })} />
              </Field>
              <div className={styles.row}>
                {text('Your name', i.submitterName, (v) => patchIntake({ submitterName: v }), { required: true })}
                {text('Your phone number', i.submitterPhone, (v) => patchIntake({ submitterPhone: v }))}
              </div>
              {/* The server records the signed-in address as the Requestor Email, so it is shown, not edited. */}
              {user.email && <DataField label="Your email"><Link href={`mailto:${user.email}`}>{user.email}</Link></DataField>}
              <Text size={200}>Submitted requests cannot be edited. Contact the virtual lodging team to change one.</Text>
            </>)}
          </DialogContent>
          <DialogActions>
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Cancel</Button>
            </DialogTrigger>
            {stepIndex > 0 && <Button appearance="secondary" onClick={() => goTo(stepIndex - 1)}>Back</Button>}
            {isLast
              ? <Button appearance="primary" disabled={submit.isPending} onClick={onSubmit}>Submit request</Button>
              : <Button appearance="primary" onClick={onNext}>Next</Button>}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
