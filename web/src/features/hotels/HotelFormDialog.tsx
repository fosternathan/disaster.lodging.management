import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
import { GoToButton } from '../../components/GoToButton';
import {
  CANCELLATION_POLICY_LABELS,
  LODGING_REQUEST_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  formatContractVersion,
  formatDisasterResponse,
} from '../../api/labels';
import { useAuth } from '../../auth/AuthContext';
import { tabLabel } from '../../utils/tabLabel';
import { useLookupCategory } from '../lookups/lookups.api';
import { useContracts } from '../contracts/contracts.api';
import { useLodgingRequests } from '../lodging-requests/lodgingRequests.api';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import type { CancellationPolicy, Hotel, PaymentMethod, UpsertHotel } from '../../api/types';
import { ContractStatusPill, DisasterResponseStatusPill, LodgingRequestStatusPill, LodgingRequestTypePill } from '../../components/Pills';
import { Dropdown } from '../../components/Dropdown';

const useStyles = makeStyles({
  // Grid rows with minmax(0, …) columns: fields shrink to fit the dialog (a flex row or a Dropdown's own
  // min-width would otherwise push the last field off the right edge and cause a horizontal scrollbar).
  addressRow: { display: 'grid', gap: '16px', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' },
  cityRow: { display: 'grid', gap: '16px', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 2fr) minmax(0, 1fr)' },
  contactRow: { display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
  roomRow: { display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
  twoColumnRow: { display: 'grid', gap: '16px', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  grow: { minWidth: 0 },
  fullWidthControl: { minWidth: 0, width: '100%' },
  sectionLabel: { color: tokens.colorBrandForeground1, fontWeight: tokens.fontWeightSemibold, marginTop: '8px' },
  // Wider rather than taller: fields that can sit side by side should, instead
  // of wrapping into extra rows that push the dialog's height past the viewport.
  surface: { maxWidth: 'min(820px, 95vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', minWidth: 0, overflowX: 'hidden' },
  tabPanel: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    minHeight: '360px',
    minWidth: 0,
    paddingTop: '8px',
    // Fluent inputs/dropdowns size themselves to their intrinsic width; make them fill (never exceed) their grid column.
    '& .fui-Input, & .fui-Combobox': { width: '100%', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' },
  },
});

export type HotelFormTab = 'general' | 'defaults' | 'contracts' | 'disasterResponses' | 'lodgingRequests' | 'activity';

export const EMPTY_HOTEL_FORM: UpsertHotel = {
  name: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  stateCode: '',
  zipCode: '',
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  arePetsAllowed: false,
  notes: '',
  defaultSingleRoomCount: 0,
  defaultDoubleRoomCount: 0,
  defaultAdaRoomCount: 0,
  defaultConferenceRoomCount: 0,
  defaultPaymentMethod: null,
  defaultCancellationPolicy: null,
};

export function hotelToFormValues(hotel: Hotel): UpsertHotel {
  return {
    rowVersion: hotel.rowVersion,
    name: hotel.name,
    addressLine1: hotel.addressLine1 ?? '',
    addressLine2: hotel.addressLine2 ?? '',
    city: hotel.city ?? '',
    stateCode: hotel.stateCode ?? '',
    zipCode: hotel.zipCode ?? '',
    contactName: hotel.contactName ?? '',
    contactPhone: hotel.contactPhone ?? '',
    contactEmail: hotel.contactEmail ?? '',
    arePetsAllowed: hotel.arePetsAllowed,
    notes: hotel.notes ?? '',
    defaultSingleRoomCount: hotel.defaultSingleRoomCount,
    defaultDoubleRoomCount: hotel.defaultDoubleRoomCount,
    defaultAdaRoomCount: hotel.defaultAdaRoomCount,
    defaultConferenceRoomCount: hotel.defaultConferenceRoomCount ?? 0,
    defaultPaymentMethod: hotel.defaultPaymentMethod ?? null,
    defaultCancellationPolicy: hotel.defaultCancellationPolicy ?? null,
  };
}

interface HotelFormDialogProps {
  /** The saved record being edited, for its Created / Modified lines. */
  record?: Stamped;
  /** Shown at the top of the dialog, e.g. the 'record was changed' banner. */
  notice?: ReactNode;
  mode: 'create' | 'edit';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialValue: UpsertHotel;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onSubmit: (dto: UpsertHotel) => void;
  /** Edit mode only — shows a live count of Contracts on this Hotel, linking to that filtered screen. */
  hotelId?: number;
  hotelName?: string;
  /** Tab to open on (e.g. when returning from a related record via the breadcrumb). */
  initialTab?: HotelFormTab;
}

export function HotelFormDialog({ notice, mode, open, onOpenChange, initialValue, isSubmitting, errorMessage, onSubmit, hotelId, initialTab, record }: HotelFormDialogProps) {
  const styles = useStyles();
  const navigate = useNavigate();
  const location = useLocation();
  const { isAdmin } = useAuth();
  const requestStatus = useLookupCategory('LodgingRequestStatus', LODGING_REQUEST_STATUS_LABELS);
  const payment = useLookupCategory('PaymentMethod', PAYMENT_METHOD_LABELS);
  const cancellation = useLookupCategory('CancellationPolicy', CANCELLATION_POLICY_LABELS);
  const states = useLookupCategory('State');
  const [form, setForm] = useState<UpsertHotel>(initialValue);
  const [selectedTab, setSelectedTab] = useState<HotelFormTab>('general');
  const { data: allContracts } = useContracts();
  const contractsLoaded = allContracts !== undefined;
  const { data: allLodgingRequests } = useLodgingRequests();
  const lodgingRequestsLoaded = allLodgingRequests !== undefined;
  const { data: allDisasterResponses } = useDisasterResponses();
  const allLoaded = contractsLoaded && lodgingRequestsLoaded && allDisasterResponses !== undefined;
  const contractsForHotel = useMemo(
    () => (hotelId ? (allContracts ?? []).filter((c) => c.hotelId === hotelId) : []),
    [allContracts, hotelId],
  );
  const lodgingRequestsForHotel = useMemo(
    () => (hotelId ? (allLodgingRequests ?? []).filter((l) => l.hotelId === hotelId) : []),
    [allLodgingRequests, hotelId],
  );
  // A Disaster Response relates to this Hotel when a Contract or a Lodging Request there belongs to it; only open ones are listed.
  const disasterResponsesForHotel = useMemo(() => {
    const ids = new Set([...contractsForHotel.map((c) => c.disasterResponseId), ...lodgingRequestsForHotel.map((l) => l.disasterResponseId)]);
    return (allDisasterResponses ?? []).filter((d) => d.status === 'Open' && ids.has(d.id));
  }, [allDisasterResponses, contractsForHotel, lodgingRequestsForHotel]);

  /**
   * Opens a related Contract / Disaster Response / Lodging Request. The current history entry is stamped first so the
   * "Hotel {name}" breadcrumb (or the browser Back button) returns to this Hotel on the tab it was opened from.
   */
  const goToRelatedRecord = (path: string, tab: HotelFormTab, target: { editId: number; disasterResponseId?: number }) => {
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: { ...(location.state as object | null), editId: hotelId, tab },
    });
    navigate(path, { state: { ...target, fromLabel: `Hotel ${initialValue.name}` } });
  };

  useEffect(() => {
    if (open) {
      setForm(initialValue);
      setSelectedTab(initialTab ?? 'general');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const canSubmit = form.name.trim().length > 0;
  const showRelatedTab = mode === 'edit' && !!hotelId;

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>{mode === 'create' ? 'New Hotel' : 'Edit Hotel'}</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {notice}
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}
            <TabList selectedValue={selectedTab} onTabSelect={(_, data) => setSelectedTab(data.value as HotelFormTab)}>
              <Tab value="general">General</Tab>
              <Tab value="defaults">Sourcing Defaults</Tab>
              {showRelatedTab && <Tab value="contracts">{tabLabel('Contracts', contractsLoaded ? contractsForHotel.length : undefined)}</Tab>}
              {showRelatedTab && <Tab value="disasterResponses">{tabLabel('Disaster Responses', allLoaded ? disasterResponsesForHotel.length : undefined)}</Tab>}
              {showRelatedTab && <Tab value="lodgingRequests">{tabLabel('Lodging Requests', lodgingRequestsLoaded ? lodgingRequestsForHotel.length : undefined)}</Tab>}
              {showRelatedTab && <Tab value="activity">Activity</Tab>}
            </TabList>

            {selectedTab === 'general' && (
              <div className={styles.tabPanel}>
                <Field label="Name" required>
                  <Input value={form.name} onChange={(_, d) => setForm({ ...form, name: d.value })} />
                </Field>

                <Divider />
                <span className={styles.sectionLabel}>Address</span>
                <div className={styles.addressRow}>
                  <Field label="Address Line 1" className={styles.grow}>
                    <Input value={form.addressLine1 ?? ''} onChange={(_, d) => setForm({ ...form, addressLine1: d.value })} />
                  </Field>
                  <Field label="Address Line 2" className={styles.grow}>
                    <Input value={form.addressLine2 ?? ''} onChange={(_, d) => setForm({ ...form, addressLine2: d.value })} />
                  </Field>
                </div>
                <div className={styles.cityRow}>
                  <Field label="City" className={styles.grow}>
                    <Input value={form.city ?? ''} onChange={(_, d) => setForm({ ...form, city: d.value })} />
                  </Field>
                  <Field label="State" className={styles.grow}>
                    <Dropdown
                      className={styles.fullWidthControl}
                      style={{ minWidth: 0 }}
                      value={form.stateCode ? `${states.labelFor(form.stateCode)} (${form.stateCode})` : ''}
                      selectedOptions={form.stateCode ? [form.stateCode] : []}
                      placeholder="Select a state"
                      onOptionSelect={(_, d) => setForm({ ...form, stateCode: d.optionValue ?? '' })}
                    >
                      {states.optionsFor(form.stateCode).map((o) => <Option key={o.code} value={o.code} text={`${o.name} (${o.code})`}>{`${o.name} (${o.code})`}</Option>)}
                    </Dropdown>
                  </Field>
                  <Field label="Zip" className={styles.grow}>
                    <Input value={form.zipCode ?? ''} onChange={(_, d) => setForm({ ...form, zipCode: d.value })} />
                  </Field>
                </div>

                <Divider />
                <span className={styles.sectionLabel}>Point of Contact</span>
                <div className={styles.contactRow}>
                  <Field label="Contact Name" className={styles.grow}>
                    <Input value={form.contactName ?? ''} onChange={(_, d) => setForm({ ...form, contactName: d.value })} />
                  </Field>
                  <Field label="Contact Phone" className={styles.grow}>
                    <Input value={form.contactPhone ?? ''} onChange={(_, d) => setForm({ ...form, contactPhone: d.value })} />
                  </Field>
                  <Field label="Contact Email" className={styles.grow}>
                    <Input value={form.contactEmail ?? ''} onChange={(_, d) => setForm({ ...form, contactEmail: d.value })} />
                  </Field>
                </div>

                <Divider />
                <Field label="Notes">
                  <RichTextEditor ariaLabel="Notes" value={form.notes ?? ''} onChange={(html) => setForm({ ...form, notes: isRichTextEmpty(html) ? '' : html })} />
                </Field>
              </div>
            )}

            {selectedTab === 'defaults' && (
              <div className={styles.tabPanel}>
                <div className={styles.roomRow}>
                  <Field label="Total Single Rooms" className={styles.grow}>
                    <Input type="number" value={String(form.defaultSingleRoomCount)} onChange={(_, d) => setForm({ ...form, defaultSingleRoomCount: Number(d.value) || 0 })} />
                  </Field>
                  <Field label="Total Double Rooms" className={styles.grow}>
                    <Input type="number" value={String(form.defaultDoubleRoomCount)} onChange={(_, d) => setForm({ ...form, defaultDoubleRoomCount: Number(d.value) || 0 })} />
                  </Field>
                  <Field label="Total ADA Rooms" className={styles.grow}>
                    <Input type="number" value={String(form.defaultAdaRoomCount)} onChange={(_, d) => setForm({ ...form, defaultAdaRoomCount: Number(d.value) || 0 })} />
                  </Field>
                  <Field label="Total Conference Rooms" className={styles.grow}>
                    <Input type="number" value={String(form.defaultConferenceRoomCount)} onChange={(_, d) => setForm({ ...form, defaultConferenceRoomCount: Number(d.value) || 0 })} />
                  </Field>
                </div>
                <div className={styles.twoColumnRow}>
                  <Field label="Preferred Payment Method" className={styles.grow}>
                    <Dropdown
                      className={styles.fullWidthControl}
                      style={{ minWidth: 0 }}
                      value={form.defaultPaymentMethod ? payment.labelFor(form.defaultPaymentMethod) : ''}
                      selectedOptions={form.defaultPaymentMethod ? [form.defaultPaymentMethod] : []}
                      onOptionSelect={(_, d) => setForm({ ...form, defaultPaymentMethod: (d.optionValue as PaymentMethod) ?? null })}
                    >
                      {payment.optionsFor(form.defaultPaymentMethod).map((o) => <Option key={o.code} value={o.code}>{o.name}</Option>)}
                    </Dropdown>
                  </Field>
                  <Field label="Preferred Cancellation Policy" className={styles.grow}>
                    <Dropdown
                      className={styles.fullWidthControl}
                      style={{ minWidth: 0 }}
                      value={form.defaultCancellationPolicy ? cancellation.labelFor(form.defaultCancellationPolicy) : ''}
                      selectedOptions={form.defaultCancellationPolicy ? [form.defaultCancellationPolicy] : []}
                      onOptionSelect={(_, d) => setForm({ ...form, defaultCancellationPolicy: (d.optionValue as CancellationPolicy) ?? null })}
                    >
                      {cancellation.optionsFor(form.defaultCancellationPolicy).map((o) => <Option key={o.code} value={o.code}>{o.name}</Option>)}
                    </Dropdown>
                  </Field>
                </div>
                <Checkbox label="Pets allowed" checked={form.arePetsAllowed} onChange={(_, d) => setForm({ ...form, arePetsAllowed: !!d.checked })} />
              </div>
            )}

            {selectedTab === 'contracts' && showRelatedTab && (
              <div className={styles.tabPanel}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell style={{ width: 48 }} />
                      <TableHeaderCell>Contract</TableHeaderCell>
                      <TableHeaderCell>Start Date</TableHeaderCell>
                      <TableHeaderCell>End Date</TableHeaderCell>
                      <TableHeaderCell>Signed Status</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {contractsForHotel.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5}>No Contracts are associated with this Hotel.</TableCell>
                      </TableRow>
                    )}
                    {contractsForHotel.map((contract) => {
                      const label = formatContractVersion(contract.contractId, contract.version);
                      const open = () => goToRelatedRecord('/contracts', 'contracts', { editId: contract.id, disasterResponseId: contract.disasterResponseId });
                      return (
                        <TableRow key={contract.id}>
                          <TableCell><GoToButton label={`Go to Contract ${label}`} onClick={open} /></TableCell>
                          <TableCell>{label}</TableCell>
                          <TableCell>{contract.startDate}</TableCell>
                          <TableCell>{contract.endDate}</TableCell>
                          <TableCell><ContractStatusPill status={contract.status} /></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {selectedTab === 'disasterResponses' && showRelatedTab && (
              <div className={styles.tabPanel}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell style={{ width: 48 }} />
                      <TableHeaderCell>Disaster Response</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {disasterResponsesForHotel.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={3}>No Disaster Responses are associated with this Hotel.</TableCell>
                      </TableRow>
                    )}
                    {disasterResponsesForHotel.map((dr) => {
                      const label = formatDisasterResponse(dr);
                      // The Disaster Responses screen is Admin-only, so everyone else just sees the name.
                      const open = () => goToRelatedRecord('/disaster-responses', 'disasterResponses', { editId: dr.id });
                      return (
                        <TableRow key={dr.id}>
                          <TableCell>{isAdmin && <GoToButton label={`Go to Disaster Response ${label}`} onClick={open} />}</TableCell>
                          <TableCell>{label}</TableCell>
                          <TableCell><DisasterResponseStatusPill status={dr.status} /></TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            {selectedTab === 'activity' && showRelatedTab && hotelId && <ActivityTab type="hotel" id={hotelId} />}

            {selectedTab === 'lodgingRequests' && showRelatedTab && (
              <div className={styles.tabPanel}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell style={{ width: 48 }} />
                      <TableHeaderCell>Request Id</TableHeaderCell>
                      <TableHeaderCell>Request Date</TableHeaderCell>
                      <TableHeaderCell>Type</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lodgingRequestsForHotel.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5}>No Lodging Requests are associated with this Hotel.</TableCell>
                      </TableRow>
                    )}
                    {lodgingRequestsForHotel.map((request) => {
                      const open = () => goToRelatedRecord('/lodging-requests', 'lodgingRequests', { editId: request.id, disasterResponseId: request.disasterResponseId });
                      return (
                        <TableRow key={request.id}>
                          <TableCell><GoToButton label={`Go to Lodging Request ${request.requestId}`} onClick={open} /></TableCell>
                          <TableCell>{request.requestId}</TableCell>
                          <TableCell>{request.requestDate}</TableCell>
                          <TableCell><LodgingRequestTypePill type={request.actionType} /></TableCell>
                          <TableCell><LodgingRequestStatusPill status={request.status} label={requestStatus.labelFor(request.status)} /></TableCell>
                        </TableRow>
                      );
                    })}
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
            <Button appearance="primary" disabled={!canSubmit || isSubmitting} onClick={() => onSubmit(form)}>
              {mode === 'create' ? 'Create' : 'Save'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
