import { useMemo } from 'react';
import { isAmendmentId, roomCountRequired } from './amendments';
import {
  Checkbox,
  Field,
  Input,
  Label,
  Link,
  Option,
  Radio,
  RadioGroup,
  makeStyles,
  mergeClasses,
  tokens,
  useId,
} from '@fluentui/react-components';
import { DataField } from '../../components/DataField';
import { RichTextEditor } from '../../components/RichTextEditor';
import { useAuth } from '../../auth/AuthContext';
import { useStayDates } from '../../utils/stayDates';
import { useRequestorDirectory } from './directory.api';
import { useClients } from '../clients/clients.api';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useLookupCategory } from '../lookups/lookups.api';
import { LODGING_REQUEST_ACTION_TYPE_LABELS, LODGING_REQUEST_STATUS_LABELS, formatDisasterResponse } from '../../api/labels';
import type { LodgingRequestActionType, LodgingRequestStatus } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';

const useStyles = makeStyles({
  // Never shrink: inside the dialog's flex column a shorter box would let the sections below draw over the form.
  panel: { display: 'flex', flexDirection: 'column', flexShrink: 0, gap: '16px', minHeight: '420px', paddingTop: '8px' },
  row: { display: 'grid', gridTemplateColumns: 'repeat(24, minmax(0, 1fr))', gap: '16px', alignItems: 'start' },
  grow: { minWidth: 0, '& .fui-Combobox, & .fui-Input': { minWidth: 0, width: '100%', boxSizing: 'border-box' } },
  spread: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  typeAndId: { display: 'flex', alignItems: 'center', gap: '32px', flex: 1, minWidth: 0 },
  idGroup: { display: 'flex', alignItems: 'center', gap: '8px', flex: '0 1 auto', minWidth: 0 },
  idLabel: { whiteSpace: 'nowrap', fontWeight: tokens.fontWeightRegular },
  idInvalid: { border: `1px solid ${tokens.colorPaletteRedBorder2}` },
  emailLink: { display: 'block', paddingTop: '6px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
});


/** Everything the General tab edits; shared by the New and Edit dialogs so the two screens always look the same. */
export interface LodgingRequestFormFields {
  isStaff: boolean;
  requestId: string;
  disasterResponseId: number;
  clientId: number | null;
  requestorName: string;
  requestorEmail: string;
  requestDate: string;
  actionType: LodgingRequestActionType;
  status: LodgingRequestStatus;
  includeOnReservationReport: boolean;
  numberOfRooms: number;
  lengthOfStayDays: number;
  staffRoomsNeeded: number;
  staffAdaRoomsNeeded: number;
  staffConferenceRoomsNeeded: number;
  staffRequestNumber: string;
  notes: string;
}

interface LodgingRequestGeneralFormProps {
  values: LodgingRequestFormFields;
  onChange: (patch: Partial<LodgingRequestFormFields>) => void;
  /** A link shown beside the Request Id (e.g. "Generate Id"); null/undefined hides it. */
  requestIdLink?: { label: string; onClick: () => void } | null;
}

export function LodgingRequestGeneralForm({ values, onChange, requestIdLink }: LodgingRequestGeneralFormProps) {
  const styles = useStyles();
  const requestType = useLookupCategory('RequestType', LODGING_REQUEST_ACTION_TYPE_LABELS);
  const requestStatus = useLookupCategory('LodgingRequestStatus', LODGING_REQUEST_STATUS_LABELS);
  const idInputId = useId('request-id');
  const { data: disasterResponses } = useDisasterResponses();
  const { data: clients } = useClients();
  const { isEntra, user } = useAuth();
  // Entra: pick the Requestor from the tenant. Otherwise (or if the tenant list can't be loaded) name and email are typed in.
  const directory = useRequestorDirectory(!!isEntra);
  const pickFromDirectory = !!isEntra && !directory.isError;
  const requestorOptions = useMemo(() => {
    const list = [...(directory.data ?? [])];
    const current = values.requestorEmail.trim();
    // Keep a saved Requestor who is no longer in the list (or the signed-in user, e.g. a DR user outside the groups) selectable.
    const ensure = (email: string | undefined, name: string) => {
      if (email && !list.some((u) => u.email.toLowerCase() === email.toLowerCase())) list.unshift({ displayName: name, email });
    };
    ensure(current || undefined, values.requestorName.trim() || current);
    if (!current) ensure(user.email, user.displayName);
    return list;
  }, [directory.data, values.requestorName, values.requestorEmail, user.email, user.displayName]);
  const selectedRequestor = requestorOptions.find((u) => u.email.toLowerCase() === values.requestorEmail.trim().toLowerCase());

  const stay = useStayDates(values.requestDate, values.lengthOfStayDays, ({ startDate, nights }) =>
    onChange({ ...(startDate !== undefined ? { requestDate: startDate } : {}), ...(nights !== undefined ? { lengthOfStayDays: nights } : {}) }),
  );

  const dr = disasterResponses?.find((item) => item.id === values.disasterResponseId);
  const clientOptions = useMemo(() => (clients ?? []).filter((c) => c.disasterResponseId === values.disasterResponseId), [clients, values.disasterResponseId]);
  const selectedClient = clients?.find((c) => c.id === values.clientId);
  // Only open Disaster Responses are offered (the current selection stays so a saved record still displays).
  const drOptions = (disasterResponses ?? []).filter((item) => item.status === 'Open' || item.id === values.disasterResponseId);

  const drMissing = !values.disasterResponseId;
  const clientMissing = !values.isStaff && !values.clientId;
  const requestorMissing = values.requestorEmail.trim().length === 0;
  const idMissing = values.requestId.trim().length === 0;
  // A staff cancel / extend request starts with no room count, and a New client request needs at least one room; enter it before saving.
  const roomsRequired = roomCountRequired(values);
  const roomsMissing = roomsRequired && values.numberOfRooms <= 0;

  // A cancellation has no stay of its own, so no end date or length of stay.
  const isCancellation = values.actionType === 'Cancellation';

  const emailLink = values.requestorEmail.trim() ? (
    <Link className={styles.emailLink} href={`mailto:${values.requestorEmail.trim()}`}>{values.requestorEmail}</Link>
  ) : null;

  return (
    <div className={styles.panel}>
      <div className={styles.spread}>
        <div className={styles.typeAndId}>
          <RadioGroup
            layout="horizontal"
            value={values.isStaff ? 'staff' : 'client'}
            onChange={(_, d) => onChange({ isStaff: d.value === 'staff', clientId: null })}
          >
            <Radio value="client" label="Client" />
            <Radio value="staff" label="Staff" />
          </RadioGroup>
          <div className={styles.idGroup}>
            <Label htmlFor={idInputId} required className={styles.idLabel}>Request Id</Label>
            <Input
              id={idInputId}
              className={mergeClasses(idMissing && styles.idInvalid)}
              style={{ width: '260px', minWidth: 0 }}
              value={values.requestId}
              onChange={(_, d) => onChange({ requestId: d.value })}
            />
            {requestIdLink && (
              <Link as="button" onClick={requestIdLink.onClick} style={{ whiteSpace: 'nowrap' }}>
                {requestIdLink.label}
              </Link>
            )}
          </div>
        </div>
        <Checkbox
          label="Include On Res. Report?"
          checked={values.includeOnReservationReport}
          onChange={(_, d) => onChange({ includeOnReservationReport: d.checked === true })}
        />
      </div>

      <div className={styles.row}>
        <Field
          label="Disaster Response"
          required
          className={styles.grow}
          style={{ gridColumn: values.isStaff ? 'span 6' : 'span 8' }}
          validationState={drMissing ? 'error' : 'none'}
        >
          <Dropdown
            placeholder="Find items"
            value={dr ? formatDisasterResponse(dr) : ''}
            selectedOptions={values.disasterResponseId ? [String(values.disasterResponseId)] : []}
            onOptionSelect={(_, d) => onChange({ disasterResponseId: Number(d.optionValue), clientId: null })}
          >
            {drOptions.map((item) => (
              <Option key={item.id} value={String(item.id)} text={formatDisasterResponse(item)}>
                {formatDisasterResponse(item)}
              </Option>
            ))}
          </Dropdown>
        </Field>
        {values.isStaff ? (
          <>
            <Field label="Nbr. Regular Beds" className={styles.grow} style={{ gridColumn: 'span 3' }}>
              <Input style={{ width: '90px' }}
                type="number"
                min={0}
                value={!values.staffRoomsNeeded && isAmendmentId(values.requestId ?? '') ? '' : String(values.staffRoomsNeeded)}
                onChange={(_, d) => onChange({ staffRoomsNeeded: Number(d.value) || 0 })}
              />
            </Field>
            <Field label="Nbr. ADA Beds" className={styles.grow} style={{ gridColumn: 'span 3' }}>
              <Input style={{ width: '90px' }}
                type="number"
                min={0}
                value={!values.staffAdaRoomsNeeded && isAmendmentId(values.requestId ?? '') ? '' : String(values.staffAdaRoomsNeeded)}
                onChange={(_, d) => onChange({ staffAdaRoomsNeeded: Number(d.value) || 0 })}
              />
            </Field>
            <Field label="Nbr. Conf. Rooms" className={styles.grow} style={{ gridColumn: 'span 3' }}>
              <Input style={{ width: '90px' }}
                type="number"
                min={0}
                value={String(values.staffConferenceRoomsNeeded)}
                onChange={(_, d) => onChange({ staffConferenceRoomsNeeded: Math.max(0, Number(d.value) || 0) })}
              />
            </Field>
            <Field label="VCN Number" className={styles.grow} style={{ gridColumn: 'span 4' }}>
              <Input style={{ width: '140px' }} value={values.staffRequestNumber} onChange={(_, d) => onChange({ staffRequestNumber: d.value })} />
            </Field>
          </>
        ) : (
          <Field
            label="Client"
            required
            className={styles.grow}
            style={{ gridColumn: 'span 8' }}
            validationState={clientMissing && !drMissing ? 'error' : 'none'}
          >
            <Dropdown
              placeholder={values.disasterResponseId ? 'Select a Client' : 'Select a Disaster Response first'}
              disabled={!values.disasterResponseId}
              value={selectedClient ? `${selectedClient.lastName}, ${selectedClient.firstName}` : ''}
              selectedOptions={values.clientId ? [String(values.clientId)] : []}
              onOptionSelect={(_, d) => onChange({ clientId: Number(d.optionValue) })}
            >
              {clientOptions.map((c) => (
                <Option key={c.id} value={String(c.id)} text={`${c.lastName}, ${c.firstName}`}>
                  {c.lastName}, {c.firstName}
                </Option>
              ))}
            </Dropdown>
          </Field>
        )}
      </div>

      <div className={styles.row}>
        <Field
          label="Requestor"
          required={pickFromDirectory}
          className={styles.grow}
          style={{ gridColumn: 'span 8' }}
          validationState={pickFromDirectory && requestorMissing ? 'error' : 'none'}
        >
          {pickFromDirectory ? (
            <Dropdown
              placeholder={directory.isLoading ? 'Loading people...' : 'Select the person who made this request'}
              disabled={directory.isLoading}
              value={selectedRequestor?.displayName ?? ''}
              selectedOptions={selectedRequestor ? [selectedRequestor.email] : []}
              onOptionSelect={(_, d) =>
                onChange({ requestorEmail: d.optionValue ?? '', requestorName: requestorOptions.find((u) => u.email === d.optionValue)?.displayName ?? '' })
              }
            >
              {requestorOptions.map((u) => (
                <Option key={u.email} value={u.email} text={u.displayName}>
                  {u.displayName}
                </Option>
              ))}
            </Dropdown>
          ) : (
            <Input
              maxLength={255}
              placeholder="Enter the name of the person who made this request"
              value={values.requestorName}
              onChange={(_, d) => onChange({ requestorName: d.value })}
            />
          )}
        </Field>
        {pickFromDirectory ? (
          // The email comes from the tenant, so it is shown rather than edited.
          <div className={styles.grow} style={{ gridColumn: 'span 8' }}>
            <DataField label="Requestor Email">{emailLink}</DataField>
          </div>
        ) : (
          <>
            <Field
              label="Requestor Email"
              required
              className={styles.grow}
              style={{ gridColumn: 'span 8' }}
              validationState={requestorMissing ? 'error' : 'none'}
            >
              <Input
                type="email"
                maxLength={255}
                placeholder="Enter their email address"
                value={values.requestorEmail}
                onChange={(_, d) => onChange({ requestorEmail: d.value })}
              />
            </Field>
            <div className={styles.grow} style={{ gridColumn: 'span 8', alignSelf: 'end' }}>{emailLink}</div>
          </>
        )}
      </div>

      <div className={styles.row}>
        <Field label="Request Type" className={styles.grow} style={{ gridColumn: 'span 4' }}>
          <Dropdown
            value={requestType.labelFor(values.actionType)}
            selectedOptions={[values.actionType]}
            onOptionSelect={(_, d) => onChange({ actionType: d.optionValue as LodgingRequestActionType })}
          >
            {requestType.optionsFor(values.actionType).map((t) => (
              <Option key={t.code} value={t.code} text={t.name}>
                {t.name}
              </Option>
            ))}
          </Dropdown>
        </Field>
        <Field label="Effective Date" className={styles.grow} style={{ gridColumn: 'span 4' }}>
          <Input type="date" value={values.requestDate} onChange={(_, d) => stay.setStartDate(d.value)} />
        </Field>
        <Field label="End Date" className={styles.grow} style={{ gridColumn: 'span 4' }} validationState={!isCancellation && stay.error ? 'error' : 'none'} validationMessage={isCancellation ? undefined : stay.error}>
          <Input type="date" disabled={isCancellation} value={isCancellation ? '' : stay.endDate} onChange={(_, d) => stay.setEndDate(d.value)} />
        </Field>
        <Field label="Status" className={styles.grow} style={{ gridColumn: 'span 4' }}>
          <Dropdown
            value={requestStatus.labelFor(values.status)}
            selectedOptions={[values.status]}
            onOptionSelect={(_, d) => {
              const status = d.optionValue as LodgingRequestStatus;
              if (status === values.status) return;
              // Only a status change re-evaluates the flag; until then a manual override stands.
              onChange({ status, includeOnReservationReport: status === 'New' });
            }}
          >
            {requestStatus.optionsFor(values.status).map((s) => (
              <Option key={s.code} value={s.code} text={s.name}>
                {s.name}
              </Option>
            ))}
          </Dropdown>
        </Field>
        <Field
          label="Nbr. Rooms"
          required={roomsRequired}
          validationState={roomsMissing ? 'error' : 'none'}
          className={styles.grow}
          style={{ gridColumn: 'span 3' }}
        >
          <Input
            type="number"
            min={0}
            value={roomsMissing ? '' : String(values.numberOfRooms)}
            onChange={(_, d) => onChange({ numberOfRooms: Number(d.value) || 0 })}
          />
        </Field>
        <Field label="Length of Stay (nights)" className={styles.grow} style={{ gridColumn: 'span 5' }}>
          <Input type="number" min={0} disabled={isCancellation} value={isCancellation ? '' : String(values.lengthOfStayDays)} onChange={(_, d) => stay.setNights(Number(d.value) || 0)} />
        </Field>
      </div>

      <Field label="Room Request Notes">
        <RichTextEditor ariaLabel="Room Request Notes" value={values.notes} onChange={(html) => onChange({ notes: html })} />
      </Field>
    </div>
  );
}
