import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Divider,
  Field,
  Input,
  Label,
  MessageBar,
  MessageBarBody,
  Option,
  Tab,
  TabList,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { RecordStamp, type Stamped } from '../history/RecordStamp';
import { ActivityTab } from '../history/ActivityTab';
import { RichTextEditor, isRichTextEmpty } from '../../components/RichTextEditor';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useLodgingRequests } from '../lodging-requests/lodgingRequests.api';
import { useContracts } from '../contracts/contracts.api';
import { useHotels } from '../hotels/hotels.api';
import { useLookupCategory } from '../lookups/lookups.api';
import { ClientContractsPanel, ClientHotelsPanel, buildClientStays } from './ClientContractsPanel';
import { ClientRoomHistoryPanel } from './ClientRoomHistoryPanel';
import { useClientRoomHistory } from './clients.api';
import { tabLabel } from '../../utils/tabLabel';
import { GoToButton } from '../../components/GoToButton';
import type { Client, UpsertClient } from '../../api/types';
import { LodgingRequestStatusPill, LodgingRequestTypePill } from '../../components/Pills';
import { Dropdown } from '../../components/Dropdown';

const useStyles = makeStyles({
  row: { display: 'flex', gap: '16px', flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: '160px' },
  sectionLabel: {
    color: tokens.colorBrandForeground1,
    fontWeight: tokens.fontWeightSemibold,
    marginTop: '4px',
  },
  surface: { maxWidth: 'min(960px, 95vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', minWidth: 0, boxSizing: 'border-box', overflowX: 'hidden' },
  tabPanel: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    paddingTop: '8px',
    minWidth: 0,
    // Fluent inputs/dropdowns size to their intrinsic width; make them fill (never exceed) their column so
    // right-hand controls are not pushed under the dialog's vertical scrollbar.
    '& .fui-Input, & .fui-Combobox': { width: '100%', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' },
  },
});

/** Check-out and lockout are disabled until a check-in date exists, so a stale value in them must not reach validation. */
export function submissionValue(form: UpsertClient): UpsertClient {
  if (form.checkInDate) return form;
  return { ...form, checkOutDate: null, lockoutDate: null, lockoutReason: '' };
}

export type ClientFormTab = 'details' | 'lodgingRequests' | 'hotels' | 'contracts' | 'roomHistory' | 'activity';

export const EMPTY_CLIENT_FORM: UpsertClient = {
  disasterResponseId: 0,
  firstName: '',
  lastName: '',
  notes: '',
  checkInDate: null,
  checkOutDate: null,
  lockoutDate: null,
  lockoutReason: '',
  roomNumber: '',
  numberOfPeople: 1,
  numberOfVehicles: 0,
  numberOfPets: 0,
  petTypes: '',
  otherPetType: '',
  currentLocation: '',
  rcCareCaseNumber: '',
  needsAdaRoom: false,
  lengthOfStayDays: 1,
  numberOfRooms: 1,
};

export function clientToFormValues(client: Client): UpsertClient {
  return {
    rowVersion: client.rowVersion,
    disasterResponseId: client.disasterResponseId,
    firstName: client.firstName,
    lastName: client.lastName,
    notes: client.notes ?? '',
    checkInDate: client.checkInDate ?? null,
    checkOutDate: client.checkOutDate ?? null,
    lockoutDate: client.lockoutDate ?? null,
    lockoutReason: client.lockoutReason ?? '',
    roomNumber: client.roomNumber ?? '',
    numberOfPeople: client.numberOfPeople,
    numberOfVehicles: client.numberOfVehicles,
    numberOfPets: client.numberOfPets,
    petTypes: client.petTypes ?? '',
    otherPetType: client.otherPetType ?? '',
    currentLocation: client.currentLocation ?? '',
    rcCareCaseNumber: client.rcCareCaseNumber ?? '',
    needsAdaRoom: client.needsAdaRoom,
    lengthOfStayDays: client.lengthOfStayDays,
    numberOfRooms: client.numberOfRooms,
  };
}


function petTypesToArray(value: string | null | undefined): string[] {
  return (value ?? '').split(',').map((v) => v.trim()).filter(Boolean);
}

interface ClientFormDialogProps {
  /** The saved record being edited, for its Created / Modified lines. */
  record?: Stamped;
  /** Shown at the top of the dialog, e.g. the 'record was changed' banner. */
  notice?: ReactNode;
  mode: 'create' | 'edit';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialValue: UpsertClient;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: UpsertClient) => void;
  /** Edit mode only — shows a live count of this Client's Lodging Requests, linking to that filtered screen. */
  clientId?: number;
  /** Edit mode only — the tab to open on, used when returning here from a related Hotel or Contract. */
  initialTab?: ClientFormTab;
}

export function ClientFormDialog({ notice, mode, open, onOpenChange, initialValue, isSubmitting, errorMessage, onSubmit, clientId, initialTab, record }: ClientFormDialogProps) {
  const styles = useStyles();
  const { data: disasterResponses } = useDisasterResponses();
  const [form, setForm] = useState<UpsertClient>(initialValue);
  const [selectedTab, setSelectedTab] = useState<ClientFormTab>('details');
  const { data: drLodgingRequests } = useLodgingRequests(form.disasterResponseId || undefined);
  const lodgingRequestsForClient = clientId ? drLodgingRequests?.filter((l) => l.clientId === clientId) : undefined;
  const { data: contracts } = useContracts(form.disasterResponseId || undefined);
  const { data: hotels } = useHotels();
  const selectedDisasterResponse = disasterResponses?.find((d) => d.id === form.disasterResponseId);
  const navigate = useNavigate();
  const location = useLocation();
  const stays = buildClientStays(lodgingRequestsForClient ?? [], hotels, contracts);
  const { data: roomHistory } = useClientRoomHistory(clientId);
  // Counts for the related tabs; undefined (no count shown) until the Client's Lodging Requests have loaded.
  const loaded = lodgingRequestsForClient !== undefined;
  const hotelCount = loaded ? stays.length : undefined;
  const contractCount = loaded ? stays.filter((s) => s.contract).length : undefined;

  /** Opens a related Hotel/Contract, stamping this history entry so Back (breadcrumb or browser) reopens this Client on the tab it was opened from. */
  const goToRelatedRecord = (path: string, editId: number, tab: ClientFormTab) => {
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: { ...(location.state as object | null), editId: clientId, tab },
    });
    navigate(path, {
      state: { editId, fromLabel: `Client ${initialValue.lastName}, ${initialValue.firstName}` },
    });
  };

  useEffect(() => {
    if (open) {
      setForm(initialValue);
      setSelectedTab(initialTab ?? 'details');
      setTouched(new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Pet types are admin-managed lookups and Clients store the lookup ids. Older records stored the names (Cat/Dog/Other),
  // so a token resolves by id, code or name; anything unresolved (e.g. a type hidden since) is preserved untouched.
  const { options: petOptions } = useLookupCategory('PetType');
  const petTokens = petTypesToArray(form.petTypes);
  const resolvePet = (token: string) => petOptions.find((o) => String(o.id) === token || o.code === token || o.name === token);
  const selectedPetIds = new Set(petTokens.map((t) => resolvePet(t)?.id).filter((id): id is number => id !== undefined));
  const unresolvedPetTokens = petTokens.filter((t) => !resolvePet(t));
  const otherPetId = petOptions.find((o) => o.code === 'Other')?.id;
  const otherSelected = otherPetId !== undefined && selectedPetIds.has(otherPetId);
  const togglePetType = (id: number) => {
    const next = new Set(selectedPetIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    setForm({
      ...form,
      petTypes: [...petOptions.filter((o) => next.has(o.id)).map((o) => o.id), ...unresolvedPetTokens].join(', '),
      otherPetType: otherPetId !== undefined && next.has(otherPetId) ? form.otherPetType : '',
    });
  };

  // A required field shows its error once the user has changed it, and keeps it live until it is filled in.
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const touch = (field: string) => setTouched((current) => new Set(current).add(field));
  const drMissing = !(form.disasterResponseId > 0);
  const firstNameMissing = !form.firstName.trim();
  const lastNameMissing = !form.lastName.trim();
  const fieldError = (field: string, missing: boolean) => (touched.has(field) && missing ? 'error' : 'none');
  const otherPetMissing = otherSelected && !(form.otherPetType ?? '').trim();
  const adaNoteMissing = form.needsAdaRoom && isRichTextEmpty(form.notes ?? '');
  const canSubmit = form.firstName.trim().length > 0 && form.lastName.trim().length > 0 && form.disasterResponseId > 0 && !otherPetMissing && !adaNoteMissing;
  const showRelatedTab = mode === 'edit' && !!clientId;

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>{mode === 'create' ? 'New Client' : 'Edit Client'}</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {notice}
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            <TabList selectedValue={selectedTab} onTabSelect={(_, data) => setSelectedTab(data.value as ClientFormTab)}>
              <Tab value="details">Details</Tab>
              {showRelatedTab && <Tab value="lodgingRequests">{tabLabel('Lodging Requests', lodgingRequestsForClient?.length)}</Tab>}
              {showRelatedTab && <Tab value="hotels">{tabLabel('Hotels', hotelCount)}</Tab>}
              {showRelatedTab && <Tab value="contracts">{tabLabel('Contracts', contractCount)}</Tab>}
              {showRelatedTab && <Tab value="roomHistory">{tabLabel('Room Number History', roomHistory?.length)}</Tab>}
              {showRelatedTab && <Tab value="activity">Activity</Tab>}
            </TabList>

            {selectedTab === 'details' && (
              <div className={styles.tabPanel}>
                <Field label="Disaster Response" required validationState={fieldError('disasterResponse', drMissing)} validationMessage={drMissing && touched.has('disasterResponse') ? 'Choose a Disaster Response.' : undefined}>
                  <Dropdown
                    placeholder="Select a Disaster Response"
                    value={selectedDisasterResponse ? `${selectedDisasterResponse.droNumber} — ${selectedDisasterResponse.name}` : ''}
                    selectedOptions={form.disasterResponseId ? [String(form.disasterResponseId)] : []}
                    onOptionSelect={(_, d) => { touch('disasterResponse'); setForm({ ...form, disasterResponseId: Number(d.optionValue) }); }}
                  >
                    {disasterResponses
                      ?.filter((d) => d.status === 'Open' || d.id === form.disasterResponseId)
                      .map((d) => (
                        <Option key={d.id} value={String(d.id)} text={`${d.droNumber} — ${d.name}`}>
                          {d.droNumber} — {d.name}
                        </Option>
                      ))}
                  </Dropdown>
                </Field>
            <div className={styles.row}>
              <Field label="First Name" required className={styles.grow} validationState={fieldError('firstName', firstNameMissing)} validationMessage={firstNameMissing && touched.has('firstName') ? 'Enter a first name.' : undefined}>
                <Input value={form.firstName} onChange={(_, d) => { touch('firstName'); setForm({ ...form, firstName: d.value }); }} />
              </Field>
              <Field label="Last Name" required className={styles.grow} validationState={fieldError('lastName', lastNameMissing)} validationMessage={lastNameMissing && touched.has('lastName') ? 'Enter a last name.' : undefined}>
                <Input value={form.lastName} onChange={(_, d) => { touch('lastName'); setForm({ ...form, lastName: d.value }); }} />
              </Field>
            </div>

            <Divider />
            <span className={styles.sectionLabel}>Stay Details</span>
            <div className={styles.row}>
              <Field label="Number of People" className={styles.grow}>
                <Input type="number" value={String(form.numberOfPeople)} onChange={(_, d) => setForm({ ...form, numberOfPeople: Number(d.value) || 0 })} />
              </Field>
              <Field label="Number of Rooms" className={styles.grow}>
                <Input type="number" value={String(form.numberOfRooms)} onChange={(_, d) => setForm({ ...form, numberOfRooms: Number(d.value) || 0 })} />
              </Field>
              <Field label="Length of Stay (days)" className={styles.grow}>
                <Input type="number" value={String(form.lengthOfStayDays)} onChange={(_, d) => setForm({ ...form, lengthOfStayDays: Number(d.value) || 0 })} />
              </Field>
            </div>
            <div className={styles.row}>
              <Field label="Number of Vehicles" className={styles.grow}>
                <Input type="number" value={String(form.numberOfVehicles)} onChange={(_, d) => setForm({ ...form, numberOfVehicles: Number(d.value) || 0 })} />
              </Field>
              <Field label="Number of Pets" className={styles.grow}>
                <Input type="number" value={String(form.numberOfPets)} onChange={(_, d) => {
                  const count = Math.max(0, Number(d.value) || 0);
                  setForm(count === 0 ? { ...form, numberOfPets: 0, petTypes: '', otherPetType: '' } : { ...form, numberOfPets: count });
                }} />
              </Field>
              <div className={styles.grow} style={{ flex: 2 }}>
                <Label>Pet Types</Label>
                <div role="group" aria-label="Pet Types" style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', paddingTop: '4px' }}>
                  {petOptions.map((pet) => (
                    <Checkbox key={pet.id} label={pet.name} disabled={form.numberOfPets <= 0} checked={selectedPetIds.has(pet.id)} onChange={() => togglePetType(pet.id)} />
                  ))}
                </div>
              </div>
            </div>
            {otherSelected && (
              <Field label="Other Pet" required validationState={fieldError('otherPet', !!otherPetMissing)} validationMessage={otherPetMissing && touched.has('otherPet') ? 'Describe the other pet.' : undefined}>
                <Input
                  value={form.otherPetType ?? ''}
                  placeholder="Describe the pet (e.g. Rabbit)"
                  onChange={(_, d) => { touch('otherPet'); setForm({ ...form, otherPetType: d.value }); }}
                />
              </Field>
            )}
            <Checkbox
              label="Needs ADA room"
              checked={form.needsAdaRoom}
              onChange={(_, d) => setForm({ ...form, needsAdaRoom: !!d.checked })}
            />

            <Divider />
            <span className={styles.sectionLabel}>Location &amp; Case Info</span>
            <div className={styles.row}>
              <Field label="Current Location" className={styles.grow}>
                <Input value={form.currentLocation ?? ''} onChange={(_, d) => setForm({ ...form, currentLocation: d.value })} />
              </Field>
              <Field label="RC Care Case Number" className={styles.grow}>
                <Input value={form.rcCareCaseNumber ?? ''} onChange={(_, d) => setForm({ ...form, rcCareCaseNumber: d.value })} />
              </Field>
            </div>

            {mode === 'edit' && (
              <>
                <Divider />
                <span className={styles.sectionLabel}>Check-In / Check-Out / Lockout</span>
                <div className={styles.row}>
                  <Field label="Check-In Date" className={styles.grow}>
                    <Input type="date" value={form.checkInDate ?? ''} onChange={(_, d) => setForm({ ...form, checkInDate: d.value || null })} />
                  </Field>
                  <Field label="Check-Out Date" className={styles.grow}>
                    <Input
                      type="date"
                      value={form.checkOutDate ?? ''}
                      disabled={!form.checkInDate}
                      onChange={(_, d) => setForm({ ...form, checkOutDate: d.value || null })}
                    />
                  </Field>
                  <Field label="Room #" className={styles.grow}>
                    <Input value={form.roomNumber ?? ''} onChange={(_, d) => setForm({ ...form, roomNumber: d.value })} />
                  </Field>
                </div>
                <div className={styles.row}>
                  <Field label="Lockout Date" className={styles.grow}>
                    <Input
                      type="date"
                      value={form.lockoutDate ?? ''}
                      disabled={!form.checkInDate}
                      onChange={(_, d) => setForm({ ...form, lockoutDate: d.value || null })}
                    />
                  </Field>
                  <Field label="Lockout Reason" className={styles.grow} style={{ flex: 2 }}>
                    <Input value={form.lockoutReason ?? ''} onChange={(_, d) => setForm({ ...form, lockoutReason: d.value })} />
                  </Field>
                </div>
              </>
            )}

            <Divider />
            <Field
              label="Notes"
              required={form.needsAdaRoom}
              validationState={adaNoteMissing ? 'error' : undefined}
              validationMessage={adaNoteMissing ? 'A note is required when the Client needs an ADA room (e.g. the accessibility need).' : undefined}
            >
              <RichTextEditor ariaLabel="Notes" value={form.notes ?? ''} onChange={(html) => setForm({ ...form, notes: isRichTextEmpty(html) ? '' : html })} />
            </Field>
              </div>
            )}

            {selectedTab === 'hotels' && showRelatedTab && (
              <div className={styles.tabPanel}>
                <ClientHotelsPanel stays={stays} onOpenHotel={(hotelId) => goToRelatedRecord('/hotels', hotelId, 'hotels')} />
              </div>
            )}

            {selectedTab === 'contracts' && showRelatedTab && (
              <div className={styles.tabPanel}>
                <ClientContractsPanel
                  stays={stays}
                  onOpenContract={(contractId) => goToRelatedRecord('/contracts', contractId, 'contracts')}
                />
              </div>
            )}

            {selectedTab === 'roomHistory' && showRelatedTab && clientId && (
              <div className={styles.tabPanel}>
                <ClientRoomHistoryPanel clientId={clientId} />
              </div>
            )}

            {selectedTab === 'activity' && showRelatedTab && clientId && <ActivityTab type="client" id={clientId} />}

            {selectedTab === 'lodgingRequests' && showRelatedTab && (
              <div className={styles.tabPanel}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell style={{ width: 48 }} />
                      <TableHeaderCell>Request Id</TableHeaderCell>
                      <TableHeaderCell>Type</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Hotel</TableHeaderCell>
                      <TableHeaderCell>Request Date</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(lodgingRequestsForClient ?? []).length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6}>No Lodging Requests are associated with this Client.</TableCell>
                      </TableRow>
                    )}
                    {(lodgingRequestsForClient ?? []).map((request) => (
                      <TableRow key={request.id}>
                        <TableCell>
                          <GoToButton label={`Go to ${request.requestId}`} onClick={() => goToRelatedRecord('/lodging-requests', request.id, 'lodgingRequests')} />
                        </TableCell>
                        <TableCell>{request.requestId}</TableCell>
                        <TableCell><LodgingRequestTypePill type={request.actionType} /></TableCell>
                        <TableCell><LodgingRequestStatusPill status={request.status} /></TableCell>
                        <TableCell>{request.hotelName ?? '—'}</TableCell>
                        <TableCell>{request.requestDate}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </DialogContent>
          {mode === 'edit' && record && (
            <DialogActions position="start">
              <RecordStamp record={record} />
            </DialogActions>
          )}
          <DialogActions position="end">
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">Cancel</Button>
            </DialogTrigger>
            <Button appearance="primary" disabled={!canSubmit || isSubmitting} onClick={() => onSubmit(submissionValue(form))}>
              {mode === 'create' ? 'Create' : 'Save'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
