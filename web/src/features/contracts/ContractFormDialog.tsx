import { useEffect, useState, type ReactNode } from 'react';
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
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  Tab,
  TabList,
  makeStyles,
  tokens,
  type SelectTabEventHandler,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { RecordStamp, type Stamped } from '../history/RecordStamp';
import { ActivityTab } from '../history/ActivityTab';
import { AddRegular, DeleteRegular, DocumentAddRegular, DocumentDismissRegular, DocumentTableRegular } from '@fluentui/react-icons';
import { ContractLodgingRequestsTab } from './ContractLodgingRequestsTab';
import { ContractDocumentsTab, type PendingUpload } from './ContractDocumentsTab';
import { ContractLinksTab, type PendingLink } from './ContractLinksTab';
import { useTabStyles } from './contractTabStyles';
import { ReservationReportDialog } from './ReservationReportDialog';
import { GoToButton } from '../../components/GoToButton';
import { DataField } from '../../components/DataField';
import { formatAddress } from '../../utils/address';
import { useNavigate } from 'react-router-dom';
import { useDisasterResponses } from '../disaster-responses/disasterResponses.api';
import { useAuth } from '../../auth/AuthContext';
import { useHotels } from '../hotels/hotels.api';
import { HotelPicker } from '../hotels/HotelPicker';
import { RichTextEditor, isRichTextEmpty } from '../../components/RichTextEditor';
import { CountInput, CurrencyInput, OptionalCurrencyInput } from '../../components/NumericInputs';
import { useLookupCategory } from '../lookups/lookups.api';
import {
  CANCELLATION_POLICY_LABELS,
  PAYMENT_METHOD_LABELS,
  formatContractVersion,
  RESERVATION_TYPE_LABELS,
} from '../../api/labels';
import { useContracts } from './contracts.api';
import { NO_ATTACHMENT_CHANGES, type ContractAttachmentChanges } from './contractAttachments';
import type { CancellationPolicy, Contract, ContractDocument, ContractLink, PaymentMethod, ReservationType, UpsertContract } from '../../api/types';
import { contractTotals, roomDailyTax, type RoomTaxType } from './contractTotals';
import { Dropdown } from '../../components/Dropdown';

const useStyles = makeStyles({
  grow: { flex: 1, minWidth: '160px' },
  hint: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  // DialogSurface's own default max-width (600px) was clipping this wider
  // content, forcing rows to wrap and making the dialog scroll tall instead.
  surface: { maxWidth: 'min(1180px, 96vw)', width: 'min(1180px, 96vw)' },
  content: { display: 'flex', flexDirection: 'column', gap: '20px', width: '100%' },
  // Outline button in the theme's brand color (blue in Test, teal in Production); sits in its own start-aligned footer group.
  reportButton: {
    color: tokens.colorBrandForeground1,
    borderTopColor: tokens.colorBrandStroke1,
    borderRightColor: tokens.colorBrandStroke1,
    borderBottomColor: tokens.colorBrandStroke1,
    borderLeftColor: tokens.colorBrandStroke1,
    ':hover': { color: tokens.colorBrandForeground2Hover, borderTopColor: tokens.colorBrandStroke1, borderRightColor: tokens.colorBrandStroke1, borderBottomColor: tokens.colorBrandStroke1, borderLeftColor: tokens.colorBrandStroke1 },
  },
  // Remove Contract is red in every theme (not the brand color) to mark it as destructive.
  removeButton: {
    color: tokens.colorPaletteRedForeground1,
    borderTopColor: tokens.colorPaletteRedBorder2,
    borderRightColor: tokens.colorPaletteRedBorder2,
    borderBottomColor: tokens.colorPaletteRedBorder2,
    borderLeftColor: tokens.colorPaletteRedBorder2,
    ':hover': { color: tokens.colorPaletteRedForeground1, borderTopColor: tokens.colorPaletteRedBorder2, borderRightColor: tokens.colorPaletteRedBorder2, borderBottomColor: tokens.colorPaletteRedBorder2, borderLeftColor: tokens.colorPaletteRedBorder2, backgroundColor: tokens.colorPaletteRedBackground1 },
  },
});

export const EMPTY_CONTRACT_FORM: UpsertContract = {
  disasterResponseId: 0,
  hotelId: 0,
  reservationType: 'Client',
  startDate: new Date().toISOString().slice(0, 10),
  endDate: new Date().toISOString().slice(0, 10),
  singleRoomCount: 0,
  doubleRoomCount: 0,
  adaRoomCount: 0,
  conferenceRoomCount: 0,
  singleRoomRate: 0,
  doubleRoomRate: 0,
  adaRoomRate: 0,
  conferenceRoomRate: 0,
  cancellationPolicy: 'Hours48',
  paymentMethod: 'DirectBill',
  cardLastFour: '',
  cardFundedAmount: null,
  directBillPoNumber: '',
  confirmationNumber: '',
  dailyPetFee: 0,
  oneTimePetFee: 0,
  dailyParkingFee: 0,
  arePetsAllowed: false,
  dailyTaxRate: 0,
  donatedRoomsCount: 0,
  redCrossResponsibleForIncidentals: false,
  singleRoomDailyTax: null,
  doubleRoomDailyTax: null,
  adaRoomDailyTax: null,
  conferenceRoomDailyTax: null,
  additionalTaxes: [],
  notes: '',
};

export function contractToFormValues(contract: Contract): UpsertContract {
  return {
    rowVersion: contract.rowVersion,
    disasterResponseId: contract.disasterResponseId,
    hotelId: contract.hotelId,
    reservationType: contract.reservationType,
    startDate: contract.startDate,
    endDate: contract.endDate,
    singleRoomCount: contract.singleRoomCount,
    doubleRoomCount: contract.doubleRoomCount,
    adaRoomCount: contract.adaRoomCount,
    conferenceRoomCount: contract.conferenceRoomCount,
    singleRoomRate: contract.singleRoomRate,
    doubleRoomRate: contract.doubleRoomRate,
    adaRoomRate: contract.adaRoomRate,
    conferenceRoomRate: contract.conferenceRoomRate,
    cancellationPolicy: contract.cancellationPolicy,
    paymentMethod: contract.paymentMethod,
    cardLastFour: contract.cardLastFour ?? '',
    cardFundedAmount: contract.cardFundedAmount ?? null,
    directBillPoNumber: contract.directBillPoNumber ?? '',
    confirmationNumber: contract.confirmationNumber ?? '',
    dailyPetFee: contract.dailyPetFee,
    oneTimePetFee: contract.oneTimePetFee,
    dailyParkingFee: contract.dailyParkingFee,
    arePetsAllowed: contract.arePetsAllowed,
    dailyTaxRate: contract.dailyTaxRate,
    donatedRoomsCount: contract.donatedRoomsCount ?? 0,
    redCrossResponsibleForIncidentals: contract.redCrossResponsibleForIncidentals ?? false,
    singleRoomDailyTax: contract.singleRoomDailyTax ?? null,
    doubleRoomDailyTax: contract.doubleRoomDailyTax ?? null,
    adaRoomDailyTax: contract.adaRoomDailyTax ?? null,
    conferenceRoomDailyTax: contract.conferenceRoomDailyTax ?? null,
    additionalTaxes: (contract.additionalTaxes ?? []).map((t) => ({ taxTypeId: t.taxTypeId, taxTypeName: t.taxTypeName, amount: t.amount })),
    notes: contract.notes ?? '',
  };
}

interface ContractFormDialogProps {
  /** Shown at the top of the dialog, e.g. the 'record was changed' banner. */
  notice?: ReactNode;
  mode: 'create' | 'edit';
  /** View mode: the same screen as edit, but nothing can be changed. */
  readOnly?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialValue: UpsertContract;
  isSubmitting: boolean;
  errorMessage?: string | null;
  /** In create mode the second argument is the Lodging Requests chosen to attach to the new Contract. */
  /** Documents and links queued on this screen are passed through, to be written after the Contract saves. */
  onSubmit: (dto: UpsertContract, lodgingRequestIds: number[], attachments: ContractAttachmentChanges) => void;
  /** Edit mode only — lets the user manage which Lodging Requests this Contract covers (one Hotel, many Lodging Requests). */
  contractId?: number;
  /** Edit mode only — the Contract's business number and version, shown read-only. */
  contractNumber?: number;
  version?: number;
  currentLodgingRequestIds?: number[];
  /** Edit mode only — ported from the legacy ContractDetailsScreen's Documents/Links sections. */
  documents?: ContractDocument[];
  links?: ContractLink[];
  /** Edit/view only, admins: the signing-document actions next to the Reservation Report. The caller owns the dialogs and calls. */
  /** An amendment's new version before it is saved: the Hotel and Disaster Response stay as they are. */
  isAmendmentDraft?: boolean;
  record?: Stamped;
  signing?: { status: string; hasDocument: boolean; busy?: boolean; onGenerate: () => void; onRemove: () => void };
}

type ContractTab = 'details' | 'rooms' | 'rates' | 'terms' | 'lodgingRequests' | 'documents' | 'links' | 'activity';

export function ContractFormDialog({
  notice,
  record,
  mode,
  readOnly = false,
  open,
  onOpenChange,
  initialValue,
  isSubmitting,
  errorMessage,
  onSubmit,
  contractId,
  contractNumber,
  version,
  currentLodgingRequestIds,
  documents,
  links,
  signing,
  isAmendmentDraft = false,
}: ContractFormDialogProps) {
  const styles = useStyles();
  const tab = useTabStyles();
  const navigate = useNavigate();
  const reservation = useLookupCategory('ReservationType', RESERVATION_TYPE_LABELS);
  const cancellation = useLookupCategory('CancellationPolicy', CANCELLATION_POLICY_LABELS);
  const payment = useLookupCategory('PaymentMethod', PAYMENT_METHOD_LABELS);
  const taxTypes = useLookupCategory('TaxType');
  const { data: disasterResponses } = useDisasterResponses();
  const { data: hotels } = useHotels();
  const { data: allContracts } = useContracts();
  // The API assigns the real id on save: the next number after the highest one in the system.
  const nextContractNumber = (allContracts ?? []).reduce((max, c) => Math.max(max, c.contractId), 0) + 1;
  const shownContractNumber = mode === 'create' ? nextContractNumber : contractNumber;
  const shownVersion = mode === 'create' ? 0 : version;
  const [form, setForm] = useState<UpsertContract>(initialValue);
  // The method's lookup says what to ask for. A hidden method (or lookups still loading) goes by the built-in rule and saved values.
  const paymentValue = payment.options.find((o) => o.code === form.paymentMethod);
  const asksForCard = paymentValue?.isCard ?? (form.paymentMethod === 'CreditCard' || !!form.cardLastFour || form.cardFundedAmount != null);
  const asksForDescription = paymentValue?.requiresDescription ?? (form.paymentMethod === 'DirectBill' || !!form.directBillPoNumber);
  const selectedHotel = hotels?.find((h) => h.id === form.hotelId);
  const [selectedLodgingRequestIds, setSelectedLodgingRequestIds] = useState<Set<number>>(new Set(currentLodgingRequestIds ?? []));
  const [selectedTab, setSelectedTab] = useState<ContractTab>('details');
  const { isAdmin, canEdit } = useAuth();
  // A contract's audit entries are Admin only, as the API enforces; a version not saved yet has none.
  const showActivity = isAdmin && mode === 'edit' && !!contractId && !isAmendmentDraft;
  const [reportOpen, setReportOpen] = useState(false);

  // Documents and links are queued here and only written when Save is clicked; Cancel discards the queue.
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [removedDocumentIds, setRemovedDocumentIds] = useState<Set<number>>(new Set());
  const [pendingLinks, setPendingLinks] = useState<PendingLink[]>([]);
  const [removedLinkIds, setRemovedLinkIds] = useState<Set<number>>(new Set());
  const [documentVisibility, setDocumentVisibility] = useState<Map<number, boolean>>(new Map());
  const [linkVisibility, setLinkVisibility] = useState<Map<number, boolean>>(new Map());

  const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  const roomLines = [
    { label: 'Single', type: 'single', countKey: 'singleRoomCount', rateKey: 'singleRoomRate', taxKey: 'singleRoomDailyTax' },
    { label: 'Double', type: 'double', countKey: 'doubleRoomCount', rateKey: 'doubleRoomRate', taxKey: 'doubleRoomDailyTax' },
    { label: 'ADA', type: 'ada', countKey: 'adaRoomCount', rateKey: 'adaRoomRate', taxKey: 'adaRoomDailyTax' },
    { label: 'Conference', type: 'conference', countKey: 'conferenceRoomCount', rateKey: 'conferenceRoomRate', taxKey: 'conferenceRoomDailyTax' },
  ].map((r) => ({
    ...r,
    type: r.type as RoomTaxType,
    countKey: r.countKey as 'singleRoomCount' | 'doubleRoomCount' | 'adaRoomCount' | 'conferenceRoomCount',
    rateKey: r.rateKey as 'singleRoomRate' | 'doubleRoomRate' | 'adaRoomRate' | 'conferenceRoomRate',
    taxKey: r.taxKey as 'singleRoomDailyTax' | 'doubleRoomDailyTax' | 'adaRoomDailyTax' | 'conferenceRoomDailyTax',
    // Each room's rate plus its own daily tax (its own amount, else the contract rate, plus additional taxes).
    total: form[r.countKey as 'singleRoomCount'] * (form[r.rateKey as 'singleRoomRate'] + roomDailyTax(form, r.type as RoomTaxType)),
  }));
  const nights = Math.max(1, Math.round((new Date(form.endDate).getTime() - new Date(form.startDate).getTime()) / 86400000));
  const { dailyTotal, grandTotal } = contractTotals(form, nights);

  const selectHotel =(hotelId: number) => {
    const hotel = hotels?.find((h) => h.id === hotelId);
    setForm({
      ...form,
      hotelId,
      singleRoomCount: mode === 'create' ? hotel?.defaultSingleRoomCount ?? form.singleRoomCount : form.singleRoomCount,
      doubleRoomCount: mode === 'create' ? hotel?.defaultDoubleRoomCount ?? form.doubleRoomCount : form.doubleRoomCount,
      adaRoomCount: mode === 'create' ? hotel?.defaultAdaRoomCount ?? form.adaRoomCount : form.adaRoomCount,
      conferenceRoomCount: mode === 'create' ? hotel?.defaultConferenceRoomCount ?? form.conferenceRoomCount : form.conferenceRoomCount,
      paymentMethod: mode === 'create' ? hotel?.defaultPaymentMethod ?? form.paymentMethod : form.paymentMethod,
      cancellationPolicy: mode === 'create' ? hotel?.defaultCancellationPolicy ?? form.cancellationPolicy : form.cancellationPolicy,
      arePetsAllowed: mode === 'create' ? hotel?.arePetsAllowed ?? form.arePetsAllowed : form.arePetsAllowed,
    });
  };

  useEffect(() => {
    if (open) {
      setForm(initialValue);
      setSelectedLodgingRequestIds(new Set(currentLodgingRequestIds ?? []));
      setSelectedTab('details');
      setPendingUploads([]);
      setRemovedDocumentIds(new Set());
      setPendingLinks([]);
      setRemovedLinkIds(new Set());
      setDocumentVisibility(new Map());
      setLinkVisibility(new Map());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Live validation: each required field explains its problem as soon as it is wrong, and Save follows the same rules.
  const problems = {
    disasterResponse: form.disasterResponseId > 0 ? undefined : 'Choose a Disaster Response.',
    hotel: form.hotelId > 0 ? undefined : 'Choose a hotel.',
    startDate: form.startDate ? undefined : 'Enter a start date.',
    endDate: !form.endDate
      ? 'Enter an end date.'
      : form.startDate && form.endDate < form.startDate ? 'The end date cannot be before the start date.' : undefined,
  };

  const canSubmit =
    !Object.values(problems).some(Boolean) &&
    (form.singleRoomCount > 0 || form.doubleRoomCount > 0 || form.adaRoomCount > 0 || form.conferenceRoomCount > 0) &&
    (form.singleRoomCount === 0 || form.singleRoomRate > 0) &&
    (form.doubleRoomCount === 0 || form.doubleRoomRate > 0) &&
    (form.adaRoomCount === 0 || form.adaRoomRate > 0) &&
    (form.conferenceRoomCount === 0 || form.conferenceRoomRate > 0) &&
    (form.additionalTaxes ?? []).every((t) => t.taxTypeId > 0); // an additional tax needs its type

  const onTabSelect: SelectTabEventHandler = (_, data) => setSelectedTab(data.value as ContractTab);

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>{isAmendmentDraft ? `New Contract Version (not saved) ${formatContractVersion(contractNumber ?? 0, version ?? 0)}` : mode === 'create' ? 'New Contract' : `${readOnly ? 'View' : 'Edit'} Contract ${contractNumber != null && version != null ? formatContractVersion(contractNumber, version) : ''}`.trim()}</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {notice}
            {errorMessage && (
              <MessageBar intent="error">
                <MessageBarBody>{errorMessage}</MessageBarBody>
              </MessageBar>
            )}

            <TabList selectedValue={selectedTab} onTabSelect={onTabSelect}>
              <Tab value="details">Details</Tab>
              <Tab value="rooms">Hotel</Tab>
              <Tab value="rates" disabled={!form.hotelId}>Rooms, Rates &amp; Fees</Tab>
              <Tab value="terms" disabled={!form.hotelId}>Terms</Tab>
              {(mode === 'create' || contractId) && <Tab value="lodgingRequests">Lodging Requests</Tab>}
              {mode === 'edit' && contractId && <Tab value="documents">Documents</Tab>}
              {mode === 'edit' && contractId && <Tab value="links">Links</Tab>}
              {showActivity && <Tab value="activity">Activity</Tab>}
            </TabList>

            <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
            {selectedTab === 'details' && (
              <div className={tab.tabPanel}>
                <div className={tab.row}>
                  <Field label="Contract Id" style={{ width: 120, minWidth: 0 }}>
                    <Input readOnly input={{ style: { width: '100%', minWidth: 0 } }} style={{ minWidth: 0 }} value={shownContractNumber != null ? String(shownContractNumber) : ''} />
                  </Field>
                  <Field label="Version" style={{ width: 100, minWidth: 0 }}>
                    <Input readOnly input={{ style: { width: '100%', minWidth: 0 } }} style={{ minWidth: 0 }} value={shownVersion != null ? String(shownVersion) : ''} />
                  </Field>
                </div>
                <div className={tab.row}>
                  <Field label="Disaster Response" required className={styles.grow} style={{ flex: 2 }} validationState={problems.disasterResponse ? 'error' : 'none'} validationMessage={problems.disasterResponse}>
                    <Dropdown
                      disabled={isAmendmentDraft}
                      placeholder="Select a Disaster Response"
                      value={disasterResponses?.find((d) => d.id === form.disasterResponseId)?.name ?? ''}
                      selectedOptions={form.disasterResponseId ? [String(form.disasterResponseId)] : []}
                      onOptionSelect={(_, d) => setForm({ ...form, disasterResponseId: Number(d.optionValue) })}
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
                </div>

                <div className={tab.row}>
                  <Field label="Start Date" required className={styles.grow} validationState={problems.startDate ? 'error' : 'none'} validationMessage={problems.startDate}>
                    <Input type="date" value={form.startDate} onChange={(_, d) => setForm({ ...form, startDate: d.value })} />
                  </Field>
                  <Field label="End Date" required className={styles.grow} validationState={problems.endDate ? 'error' : 'none'} validationMessage={problems.endDate}>
                    <Input type="date" value={form.endDate} onChange={(_, d) => setForm({ ...form, endDate: d.value })} />
                  </Field>
                </div>
                <Field label="Notes">
                  <RichTextEditor ariaLabel="Notes" disabled={readOnly} value={form.notes ?? ""} onChange={(html) => setForm({ ...form, notes: isRichTextEmpty(html) ? "" : html })} />
                </Field>
              </div>
            )}

            {selectedTab === 'rooms' && (
              <div className={tab.tabPanel}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                  <Field label="Hotel" required style={{ width: 480, maxWidth: '100%' }} validationState={problems.hotel ? 'error' : 'none'} validationMessage={problems.hotel}>
                    <HotelPicker hotelId={form.hotelId} onSelect={selectHotel} disabled={readOnly || isAmendmentDraft} />
                  </Field>
                  {form.hotelId > 0 && (
                    <GoToButton
                      label="Go to hotel"
                      onClick={() => navigate('/hotels', { state: { editId: form.hotelId, fromLabel: contractNumber ? `Contract ${contractNumber}` : 'New Contract' } })}
                    />
                  )}
                </div>
                {selectedHotel && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                    <DataField label="Address" span>{formatAddress(selectedHotel)}</DataField>
                    <DataField label="Contact Name">{selectedHotel.contactName ?? ''}</DataField>
                    <DataField label="Contact Phone">{selectedHotel.contactPhone ?? ''}</DataField>
                    <DataField label="Contact Email">{selectedHotel.contactEmail ? <Link href={`mailto:${selectedHotel.contactEmail}`}>{selectedHotel.contactEmail}</Link> : ''}</DataField>
                  </div>
                )}
              </div>
            )}

            {selectedTab === 'rates' && (
              <div className={tab.tabPanel}>
                <span className={tab.sectionLabel}>Rooms, Rates &amp; Fees</span>
                <Checkbox label="Pets allowed" checked={form.arePetsAllowed} onChange={(_, d) => setForm({ ...form, arePetsAllowed: !!d.checked })} />
                <Table size="small" style={{ tableLayout: "fixed" }}>
                  <TableHeader>
                    <TableRow>
                      <TableHeaderCell>Item</TableHeaderCell>
                      <TableHeaderCell style={{ width: 100 }}>Rooms</TableHeaderCell>
                      <TableHeaderCell style={{ width: 160 }}>Rate</TableHeaderCell>
                      <TableHeaderCell style={{ width: 160 }}>Daily Tax</TableHeaderCell>
                      <TableHeaderCell style={{ width: 130, textAlign: 'right' }}>Total</TableHeaderCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {roomLines.map((r) => (
                      <TableRow key={r.label}>
                        <TableCell>{r.label}</TableCell>
                        <TableCell>
                          <CountInput value={form[r.countKey]} onChange={(v) => setForm({ ...form, [r.countKey]: v })} />
                        </TableCell>
                        <TableCell>
                          <CurrencyInput value={form[r.rateKey]} onChange={(v) => setForm({ ...form, [r.rateKey]: v })} />
                        </TableCell>
                        <TableCell>
                          <OptionalCurrencyInput
                            ariaLabel={`${r.label} daily tax`}
                            value={form[r.taxKey]}
                            placeholder={money(form.dailyTaxRate)}
                            onChange={(v) => setForm({ ...form, [r.taxKey]: v })}
                          />
                        </TableCell>
                        <TableCell style={{ textAlign: 'right' }}>{money(r.total)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell>Default daily tax</TableCell>
                      <TableCell />
                      <TableCell />
                      <TableCell>
                        <CurrencyInput value={form.dailyTaxRate} onChange={(v) => setForm({ ...form, dailyTaxRate: v })} />
                      </TableCell>
                      <TableCell />
                    </TableRow>
                    <TableRow>
                      <TableCell>Daily Parking Fee</TableCell>
                      <TableCell />
                      <TableCell>
                        <CurrencyInput value={form.dailyParkingFee} onChange={(v) => setForm({ ...form, dailyParkingFee: v })} />
                      </TableCell>
                      <TableCell />
                      <TableCell style={{ textAlign: 'right' }}>{money(form.dailyParkingFee)}</TableCell>
                    </TableRow>
                    {form.arePetsAllowed && (
                      <TableRow>
                        <TableCell>Daily Pet Fee</TableCell>
                        <TableCell />
                        <TableCell>
                          <CurrencyInput value={form.dailyPetFee} onChange={(v) => setForm({ ...form, dailyPetFee: v, oneTimePetFee: v > 0 ? 0 : form.oneTimePetFee })} />
                        </TableCell>
                        <TableCell />
                        <TableCell style={{ textAlign: 'right' }}>{money(form.dailyPetFee)}</TableCell>
                      </TableRow>
                    )}
                    <TableRow>
                      <TableCell><strong>Daily total</strong></TableCell>
                      <TableCell colSpan={3} />
                      <TableCell style={{ textAlign: 'right' }}><strong>{money(dailyTotal)}</strong></TableCell>
                    </TableRow>
                    {form.arePetsAllowed && (
                      <TableRow>
                        <TableCell>One-Time Pet Fee</TableCell>
                        <TableCell />
                        <TableCell>
                          <CurrencyInput value={form.oneTimePetFee} onChange={(v) => setForm({ ...form, oneTimePetFee: v, dailyPetFee: v > 0 ? 0 : form.dailyPetFee })} />
                        </TableCell>
                        <TableCell />
                        <TableCell style={{ textAlign: 'right' }}>{money(form.oneTimePetFee)}</TableCell>
                      </TableRow>
                    )}
                    <TableRow>
                      <TableCell><strong>Grand total ({nights} night{nights === 1 ? '' : 's'})</strong></TableCell>
                      <TableCell colSpan={3} />
                      <TableCell style={{ textAlign: 'right' }}><strong>{money(grandTotal)}</strong></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>

                <span className={tab.sectionLabel}>Additional Taxes</span>
                <span className={styles.hint}>City, state, local or any other tax. Each is a flat amount per room per night, added to every room type.</span>
                {(form.additionalTaxes ?? []).map((tax, index) => (
                  <div key={index} style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                    <Field label="Tax type" style={{ width: 240, maxWidth: '100%' }}>
                      <Dropdown
                        style={{ width: '100%', minWidth: 0 }}
                        aria-label={`Tax type ${index + 1}`}
                        placeholder="Select a tax type"
                        value={taxTypes.options.find((o) => o.id === tax.taxTypeId)?.name ?? tax.taxTypeName ?? ''}
                        selectedOptions={tax.taxTypeId ? [String(tax.taxTypeId)] : []}
                        onOptionSelect={(_, d) =>
                          setForm({ ...form, additionalTaxes: (form.additionalTaxes ?? []).map((t, i) => (i === index ? { ...t, taxTypeId: Number(d.optionValue), taxTypeName: d.optionText } : t)) })}
                      >
                        {taxTypes.options.map((o) => (
                          <Option key={o.id} value={String(o.id)} text={o.name}>{o.name}</Option>
                        ))}
                      </Dropdown>
                    </Field>
                    <Field label="Daily amount">
                      <CurrencyInput
                        value={tax.amount}
                        onChange={(v) => setForm({ ...form, additionalTaxes: (form.additionalTaxes ?? []).map((t, i) => (i === index ? { ...t, amount: v } : t)) })}
                      />
                    </Field>
                    <Button
                      appearance="subtle"
                      icon={<DeleteRegular />}
                      aria-label={`Remove tax ${index + 1}`}
                      onClick={() => setForm({ ...form, additionalTaxes: (form.additionalTaxes ?? []).filter((_, i) => i !== index) })}
                    />
                  </div>
                ))}
                <div style={{ marginBottom: 16 }}>
                  <Button
                    appearance="outline"
                    icon={<AddRegular />}
                    onClick={() => setForm({ ...form, additionalTaxes: [...(form.additionalTaxes ?? []), { taxTypeId: 0, amount: 0 }] })}
                  >
                    Add tax
                  </Button>
                </div>
              </div>
            )}

            {selectedTab === 'terms' && (
              <div className={tab.tabPanel}>
                <span className={tab.sectionLabel}>Terms</span>
                {/* Two columns, billing on the right; they stack on a narrow screen. */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32, alignItems: 'flex-start' }}>
                  <div style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <Field label="Reservation Type">
                      <Dropdown
                        value={reservation.labelFor(form.reservationType)}
                        selectedOptions={[form.reservationType]}
                        onOptionSelect={(_, d) => setForm({ ...form, reservationType: d.optionValue as ReservationType })}
                      >
                        {reservation.optionsFor(form.reservationType).map((o) => <Option key={o.code} value={o.code}>{o.name}</Option>)}
                      </Dropdown>
                    </Field>
                    <Field label="Donated Rooms Count" style={{ width: 200, maxWidth: '100%' }}>
                      <CountInput value={form.donatedRoomsCount ?? 0} onChange={(v) => setForm({ ...form, donatedRoomsCount: v })} />
                    </Field>
                    <Checkbox label="The organization is responsible for incidentals" checked={form.redCrossResponsibleForIncidentals ?? false} onChange={(_, d) => setForm({ ...form, redCrossResponsibleForIncidentals: !!d.checked })} />
                    <Field label="Cancellation Policy">
                      <Dropdown
                        value={cancellation.labelFor(form.cancellationPolicy)}
                        selectedOptions={[form.cancellationPolicy]}
                        onOptionSelect={(_, d) => setForm({ ...form, cancellationPolicy: d.optionValue as CancellationPolicy })}
                      >
                        {cancellation.optionsFor(form.cancellationPolicy).map((o) => <Option key={o.code} value={o.code}>{o.name}</Option>)}
                      </Dropdown>
                    </Field>
                    <Field label="Confirmation Number">
                      <Input maxLength={255} value={form.confirmationNumber ?? ''} onChange={(_, d) => setForm({ ...form, confirmationNumber: d.value })} />
                    </Field>
                  </div>
                  <div style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <Field label="Payment Method">
                      <Dropdown
                        value={payment.labelFor(form.paymentMethod)}
                        selectedOptions={[form.paymentMethod]}
                        onOptionSelect={(_, d) => setForm({ ...form, paymentMethod: d.optionValue as PaymentMethod })}
                      >
                        {payment.optionsFor(form.paymentMethod).map((o) => <Option key={o.code} value={o.code}>{o.name}</Option>)}
                      </Dropdown>
                    </Field>
                    {asksForDescription && (
                      <Field label="PO # / Details">
                        <Input maxLength={255} value={form.directBillPoNumber ?? ''} onChange={(_, d) => setForm({ ...form, directBillPoNumber: d.value })} />
                      </Field>
                    )}
                    {asksForCard && (
                      <>
                        <Field label="Card Last Four">
                          <Input maxLength={4} value={form.cardLastFour ?? ''} onChange={(_, d) => setForm({ ...form, cardLastFour: d.value })} />
                        </Field>
                        <Field label="Card Funded Amount">
                          <Input type="number" value={String(form.cardFundedAmount ?? '')} onChange={(_, d) => setForm({ ...form, cardFundedAmount: d.value ? Number(d.value) : null })} />
                        </Field>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Kept mounted (just hidden) so a half-typed link or the open request survives a tab switch. */}
            {(mode === 'create' || contractId) && (
              <div hidden={selectedTab !== 'lodgingRequests'}>
                <ContractLodgingRequestsTab
                  disasterResponseId={form.disasterResponseId}
                  reservationType={form.reservationType}
                  selectedIds={selectedLodgingRequestIds}
                  onChange={setSelectedLodgingRequestIds}
                />
              </div>
            )}

            {mode === 'edit' && contractId && (
              <div hidden={selectedTab !== 'documents'}>
                <ContractDocumentsTab
                  contractId={contractId}
                  documents={documents}
                  pendingUploads={pendingUploads}
                  removedDocumentIds={removedDocumentIds}
                  onAddUpload={(upload) => setPendingUploads((current) => [...current, upload])}
                  onRemovePending={(key) => setPendingUploads((current) => current.filter((x) => x.key !== key))}
                  onRemoveExisting={(id) => setRemovedDocumentIds((current) => new Set([...current, id]))}
                  visibility={documentVisibility}
                  onSetAdminOnly={(id, adminOnly) => setDocumentVisibility((current) => new Map(current).set(id, adminOnly))}
                />
              </div>
            )}

            {mode === 'edit' && contractId && (
              <div hidden={selectedTab !== 'links'}>
                <ContractLinksTab
                  links={links}
                  pendingLinks={pendingLinks}
                  removedLinkIds={removedLinkIds}
                  onAdd={(link) => setPendingLinks((current) => [...current, link])}
                  onRemovePending={(key) => setPendingLinks((current) => current.filter((x) => x.key !== key))}
                  onRemoveExisting={(id) => setRemovedLinkIds((current) => new Set([...current, id]))}
                  visibility={linkVisibility}
                  onSetAdminOnly={(id, adminOnly) => setLinkVisibility((current) => new Map(current).set(id, adminOnly))}
                />
              </div>
            )}
            </fieldset>
            {/* Outside the fieldset, so its sort and filters still work in view mode. */}
            {selectedTab === 'activity' && showActivity && contractId && <ActivityTab type="contract" id={contractId} />}
            {record && !isAmendmentDraft && <RecordStamp record={record} />}
          </DialogContent>
          {mode === 'edit' && contractId && (
            <DialogActions position="start">
              <Button appearance="outline" className={styles.reportButton} icon={<DocumentTableRegular />} onClick={() => setReportOpen(true)}>
                Reservation Report
              </Button>
              {isAdmin && signing && (signing.status === 'Draft' || signing.status === 'Error') && (signing.hasDocument ? (
                <Button appearance="outline" className={styles.removeButton} icon={<DocumentDismissRegular />} disabled={signing.busy} onClick={signing.onRemove}>
                  Remove Contract
                </Button>
              ) : (
                <Button appearance="outline" icon={<DocumentAddRegular />} disabled={signing.busy} onClick={signing.onGenerate}>
                  Generate Contract
                </Button>
              ))}
            </DialogActions>
          )}
          <DialogActions position="end">
            <DialogTrigger disableButtonEnhancement>
              <Button appearance="secondary">{readOnly ? 'Close' : 'Cancel'}</Button>
            </DialogTrigger>
            {!readOnly && (
              <Button appearance="primary" disabled={!canSubmit || isSubmitting} onClick={() => onSubmit(form, [...selectedLodgingRequestIds], {
                ...NO_ATTACHMENT_CHANGES,
                uploads: pendingUploads.map((u) => ({ file: u.file, adminOnly: u.adminOnly, category: u.category })),
                documentVisibility: [...documentVisibility].map(([documentId, adminOnly]) => ({ documentId, adminOnly })),
                linkVisibility: [...linkVisibility].map(([linkId, adminOnly]) => ({ linkId, adminOnly })),
                removedDocumentIds: [...removedDocumentIds],
                newLinks: pendingLinks.map(({ name, url, adminOnly }) => ({ name, url, adminOnly })),
                removedLinkIds: [...removedLinkIds],
              })}>
                {mode === 'create' || isAmendmentDraft ? 'Create' : 'Save'}
              </Button>
            )}
          </DialogActions>
          {mode === 'edit' && contractId && (
            <ReservationReportDialog open={reportOpen} onOpenChange={setReportOpen} contractPk={contractId} canEdit={canEdit} />
          )}
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
