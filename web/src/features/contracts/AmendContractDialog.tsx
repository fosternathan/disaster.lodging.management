import { useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTrigger,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { Dropdown } from '../../components/Dropdown';
import { getErrorMessage } from '../../api/errors';
import type { Contract, CreateContractAmendment, LodgingRequest } from '../../api/types';
import { usePreviewAmendmentRequestId, usePreviewContractAmendment } from './contracts.api';

const EMPTY_AMENDMENT_ROOM_CHANGES = {
  singleCancel: 0,
  doubleCancel: 0,
  adaCancel: 0,
  conferenceCancel: 0,
};

const useStyles = makeStyles({
  amendSurface: {
    width: 'min(920px, calc(100vw - 32px))',
    maxWidth: 'min(920px, calc(100vw - 32px))',
  },
  amendContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '18px',
    width: '100%',
    minWidth: 0,
  },
  amendActions: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '10px',
  },
  amendActionButton: { width: '100%', minHeight: '40px' },
  contractSummary: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    columnGap: '24px',
    rowGap: '18px',
    padding: '16px',
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  summaryItem: { display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 },
  summaryLabel: { fontWeight: tokens.fontWeightSemibold },
  roomsSummary: {
    display: 'grid',
    gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
    alignItems: 'center',
    gap: '12px',
    gridColumn: '1 / -1',
  },
  roomSummaryItem: { display: 'flex', alignItems: 'center', gap: '8px' },
  amendPrompt: {
    margin: '4px 0 0',
    alignSelf: 'center',
    textAlign: 'center',
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase500,
    fontWeight: tokens.fontWeightSemibold,
  },
  requestRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(170px, 220px)',
    gap: '12px',
    alignItems: 'end',
  },
  requestIdRow: {
    display: 'grid',
    gridTemplateColumns: '110px minmax(0, 1fr)',
    gap: '12px',
    alignItems: 'center',
  },
  requestIdLabel: { fontWeight: tokens.fontWeightSemibold },
  datesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '14px',
    alignItems: 'start',
  },
  dateField: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  dateValidationMessage: {
    minHeight: '20px',
    paddingTop: '3px',
    color: tokens.colorPaletteRedForeground1,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  roomChanges: {
    display: 'grid',
    gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
    gap: '12px',
    alignItems: 'end',
  },
  roomChangesLabel: { fontWeight: tokens.fontWeightSemibold, paddingBottom: '8px' },
  changeSummary: { color: tokens.colorNeutralForeground2 },
  amendFooter: { display: 'flex', justifyContent: 'center', gap: '12px', width: '100%' },
  amendFooterButton: { minWidth: '180px' },
  '@media (max-width: 640px)': {
    contractSummary: { gridTemplateColumns: '1fr' },
    roomsSummary: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    requestRow: { gridTemplateColumns: '1fr' },
    requestIdRow: { gridTemplateColumns: '1fr' },
    datesGrid: { gridTemplateColumns: '1fr' },
    roomChanges: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    roomChangesLabel: { gridColumn: '1 / -1' },
    amendFooter: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    amendFooterButton: { minWidth: 0 },
  },
});

export interface AmendmentDraft {
  contractId: number;
  dto: CreateContractAmendment;
  contract: Contract;
}

interface AmendContractDialogProps {
  /** The contract being amended; the dialog is closed while this is null. The caller keys the dialog by the contract so each opening starts clean. */
  contract: Contract | null;
  lodgingRequests: LodgingRequest[] | undefined;
  onClose: () => void;
  /** Called just before the new version is previewed (clears the last save's error on the caller's side). */
  onBeforePreview: () => void;
  /** The server worked out the new version; the caller opens it for editing. */
  onPreviewed: (draft: AmendmentDraft) => void;
}

/** The Amend Contract dialog: pick Extension or Cancellation, the request, the dates and the rooms to cancel, then preview the new version. */
export function AmendContractDialog({ contract: creatingAmendmentFor, lodgingRequests, onClose, onBeforePreview, onPreviewed }: AmendContractDialogProps) {
  const styles = useStyles();
  const previewAmendmentRequestId = usePreviewAmendmentRequestId();
  const previewAmendment = usePreviewContractAmendment();
  const [amendmentLodgingRequestId, setAmendmentLodgingRequestId] = useState('');
  const [amendmentActionType, setAmendmentActionType] = useState<'Extension' | 'Cancellation'>('Extension');
  const [generateAmendmentRequestId, setGenerateAmendmentRequestId] = useState(false);
  const [amendmentRequestIdPreview, setAmendmentRequestIdPreview] = useState<{
    requestId: string;
    templateRequestId: string;
    contractId: number;
    sourceLodgingRequestId?: number;
    actionType: 'Extension' | 'Cancellation';
  } | null>(null);
  const [amendmentRequestIdValue, setAmendmentRequestIdValue] = useState('');
  const [amendmentDescription, setAmendmentDescription] = useState('');
  const [amendmentEffectiveDate, setAmendmentEffectiveDate] = useState('');
  const [amendmentStartDate, setAmendmentStartDate] = useState(creatingAmendmentFor?.endDate ?? '');
  const [amendmentEndDate, setAmendmentEndDate] = useState('');
  const [amendmentRoomChanges, setAmendmentRoomChanges] = useState(EMPTY_AMENDMENT_ROOM_CHANGES);

  const amendmentLodgingRequests = useMemo(
    () => lodgingRequests?.filter((request) =>
      request.disasterResponseId === creatingAmendmentFor?.disasterResponseId
      && request.actionType === amendmentActionType) ?? [],
    [creatingAmendmentFor?.disasterResponseId, amendmentActionType, lodgingRequests],
  );
  const selectedAmendmentRequest = amendmentLodgingRequests.find(
    (request) => String(request.id) === amendmentLodgingRequestId,
  );
  // The dates follow the operation and the request picked: an Extension runs from the current end date to the request's date, a Cancellation
  // from the request's date to the current end date. Set when either changes, not in an effect, so a refresh never resets dates being typed.
  const applyDefaultDates = (actionType: 'Extension' | 'Cancellation', requestDate: string) => {
    if (!creatingAmendmentFor) return;
    setAmendmentEffectiveDate(requestDate);
    if (actionType === 'Extension') {
      setAmendmentStartDate(creatingAmendmentFor.endDate);
      setAmendmentEndDate(requestDate);
    } else {
      setAmendmentStartDate(requestDate);
      setAmendmentEndDate(creatingAmendmentFor.endDate);
    }
  };
  const amendmentRoomChangeSummary = creatingAmendmentFor
    ? [
        amendmentRoomChanges.singleCancel ? `Single rooms: ${creatingAmendmentFor.singleRoomCount} to ${creatingAmendmentFor.singleRoomCount - amendmentRoomChanges.singleCancel}` : '',
        amendmentRoomChanges.doubleCancel ? `Double rooms: ${creatingAmendmentFor.doubleRoomCount} to ${creatingAmendmentFor.doubleRoomCount - amendmentRoomChanges.doubleCancel}` : '',
        amendmentRoomChanges.adaCancel ? `ADA rooms: ${creatingAmendmentFor.adaRoomCount} to ${creatingAmendmentFor.adaRoomCount - amendmentRoomChanges.adaCancel}` : '',
        amendmentRoomChanges.conferenceCancel ? `Conference rooms: ${creatingAmendmentFor.conferenceRoomCount} to ${creatingAmendmentFor.conferenceRoomCount - amendmentRoomChanges.conferenceCancel}` : '',
      ].filter(Boolean).join('; ')
    : '';
  // Date rules mirror the canvas app (and the API): Extension must end after the current end date;
  // Cancellation must start within the current range and cannot end after it.
  const amendmentVerb = amendmentActionType === 'Extension' ? 'extend' : 'cancel';
  const amendmentStartError = !amendmentStartDate
    ? `Start date is required to ${amendmentVerb} a contract.`
    : creatingAmendmentFor && amendmentActionType === 'Cancellation'
        && (amendmentStartDate < creatingAmendmentFor.startDate || amendmentStartDate >= creatingAmendmentFor.endDate)
      ? 'New start date must be after the current start date and before the existing end date.'
      : '';
  const amendmentEndError = !amendmentEndDate
    ? `End date is required to ${amendmentVerb} a contract.`
    : amendmentEndDate < amendmentStartDate
      ? 'End date cannot be before start date.'
      : creatingAmendmentFor && amendmentActionType === 'Extension' && amendmentEndDate <= creatingAmendmentFor.endDate
        ? 'New End date must be after the current end date.'
        : creatingAmendmentFor && amendmentActionType === 'Cancellation' && amendmentEndDate > creatingAmendmentFor.endDate
          ? 'New End Date cannot be after the current end date.'
          : '';
  const amendmentRequestIdPreviewIsCurrent = !!creatingAmendmentFor
    && !!amendmentRequestIdPreview
    && amendmentRequestIdPreview.contractId === creatingAmendmentFor.id
    && amendmentRequestIdPreview.actionType === amendmentActionType
    && amendmentRequestIdPreview.sourceLodgingRequestId === selectedAmendmentRequest?.id;

  const handleGenerateRequestIdClick = () => {
    if (!creatingAmendmentFor) return;
    setGenerateAmendmentRequestId(true);
    setAmendmentRequestIdPreview(null);
    setAmendmentRequestIdValue('');
    previewAmendmentRequestId.mutate(
      {
        contractId: creatingAmendmentFor.id,
        lodgingRequestId: selectedAmendmentRequest?.id,
        actionType: amendmentActionType,
      },
      {
        onSuccess: (result) => {
          setAmendmentRequestIdPreview({
            ...result,
            contractId: creatingAmendmentFor.id,
            sourceLodgingRequestId: selectedAmendmentRequest?.id,
            actionType: amendmentActionType,
          });
          setAmendmentRequestIdValue(result.requestId);
        },
      },
    );
  };
  const handleUseSelectedRequestIdClick = () => {
    setGenerateAmendmentRequestId(false);
    setAmendmentRequestIdPreview(null);
    setAmendmentRequestIdValue('');
    previewAmendmentRequestId.reset();
  };

  return (
    <Dialog open={!!creatingAmendmentFor} onOpenChange={(_, data) => !data.open && onClose()}>
        <DialogSurface className={styles.amendSurface}>
          <DialogBody>
            <ThemedDialogTitle>Amend Contract {creatingAmendmentFor?.contractId}</ThemedDialogTitle>
            <DialogContent className={styles.amendContent}>
              {lodgingRequests && amendmentLodgingRequests.length === 0 && (
                <MessageBar intent="warning">
                  <MessageBarBody>
                    No existing {amendmentActionType} requests are available. Turn on Generate Request ID to create one from this contract’s original lodging request.
                  </MessageBarBody>
                </MessageBar>
              )}
              {previewAmendment.isError && (
                <MessageBar intent="error">
                  <MessageBarBody>{getErrorMessage(previewAmendment.error)}</MessageBarBody>
                </MessageBar>
              )}
              <div className={styles.amendActions} role="group" aria-label="Amendment operation">
                {(['Extension', 'Cancellation'] as const).map((action) => (
                  <Button
                    key={action}
                    className={styles.amendActionButton}
                    appearance={amendmentActionType === action ? 'primary' : 'secondary'}
                    aria-pressed={amendmentActionType === action}
                    onClick={() => {
                      setAmendmentActionType(action);
                      applyDefaultDates(action, '');
                      setAmendmentLodgingRequestId('');
                      setAmendmentRequestIdPreview(null);
                      setAmendmentRequestIdValue('');
                      previewAmendmentRequestId.reset();
                    }}
                  >
                    {action}
                  </Button>
                ))}
              </div>

              <div className={styles.contractSummary}>
                <div className={styles.summaryItem}><span className={styles.summaryLabel}>Contract:</span><span>{creatingAmendmentFor ? `${creatingAmendmentFor.contractId}-${creatingAmendmentFor.version}` : ''}</span></div>
                <div className={styles.summaryItem}><span className={styles.summaryLabel}>Start Date:</span><span>{creatingAmendmentFor?.startDate}</span></div>
                <div className={styles.summaryItem}><span className={styles.summaryLabel}>End Date:</span><span>{creatingAmendmentFor?.endDate}</span></div>
                <div className={styles.roomsSummary}>
                  <span className={styles.summaryLabel}>Current Rooms:</span>
                  <span className={styles.roomSummaryItem}>ADA: {creatingAmendmentFor?.adaRoomCount ?? 0}</span>
                  <span className={styles.roomSummaryItem}>Single: {creatingAmendmentFor?.singleRoomCount ?? 0}</span>
                  <span className={styles.roomSummaryItem}>Double: {creatingAmendmentFor?.doubleRoomCount ?? 0}</span>
                  <span className={styles.roomSummaryItem}>Conference: {creatingAmendmentFor?.conferenceRoomCount ?? 0}</span>
                </div>
              </div>

              <h2 className={styles.amendPrompt}>Are you sure you want to amend this contract?</h2>

              <div className={styles.requestRow}>
                <Field label={`Existing ${amendmentActionType} Request`} required={!generateAmendmentRequestId}>
                  <Dropdown
                    placeholder="Select a Lodging Request"
                    selectedOptions={amendmentLodgingRequestId ? [amendmentLodgingRequestId] : []}
                    value={selectedAmendmentRequest?.requestId ?? ''}
                    onOptionSelect={(_, data) => {
                      setAmendmentLodgingRequestId(data.optionValue ?? '');
                      applyDefaultDates(amendmentActionType, lodgingRequests?.find((request) => String(request.id) === data.optionValue)?.requestDate ?? '');
                      setAmendmentRequestIdPreview(null);
                      setAmendmentRequestIdValue('');
                      previewAmendmentRequestId.reset();
                    }}
                  >
                    {amendmentLodgingRequests.map((request) => (
                      <Option key={request.id} value={String(request.id)}>{request.requestId}</Option>
                    ))}
                  </Dropdown>
                </Field>
                <Field label="Effective Date" required={generateAmendmentRequestId && !selectedAmendmentRequest}>
                  <Input
                    type="date"
                    value={selectedAmendmentRequest?.requestDate ?? amendmentEffectiveDate}
                    readOnly={!!selectedAmendmentRequest}
                    disabled={!generateAmendmentRequestId && !selectedAmendmentRequest}
                    onChange={(_, data) => {
                      setAmendmentEffectiveDate(data.value);
                      if (amendmentActionType === 'Extension') setAmendmentEndDate(data.value);
                      else setAmendmentStartDate(data.value);
                    }}
                  />
                </Field>
              </div>

              <div className={styles.requestIdRow}>
                <span className={styles.requestIdLabel}>Request ID:</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flexWrap: 'wrap' }}>
                  <Button
                    appearance={generateAmendmentRequestId ? 'primary' : 'secondary'}
                    onClick={handleGenerateRequestIdClick}
                  >
                    {generateAmendmentRequestId
                      ? selectedAmendmentRequest ? 'Refresh Generated ID' : 'Refresh ID Preview'
                      : 'Generate Request ID'}
                  </Button>
                  {generateAmendmentRequestId && selectedAmendmentRequest && (
                    <Button appearance="secondary" onClick={handleUseSelectedRequestIdClick}>
                      Use Selected Request ID
                    </Button>
                  )}
                  {generateAmendmentRequestId ? (
                    <Field label="Generated Request ID" required style={{ flex: '1 1 240px', minWidth: 220 }}>
                      <Input
                        value={amendmentRequestIdPreviewIsCurrent ? amendmentRequestIdValue : ''}
                        placeholder={previewAmendmentRequestId.isPending ? 'Generating…' : 'Click Generate Request ID'}
                        onChange={(_, data) => setAmendmentRequestIdValue(data.value)}
                      />
                    </Field>
                  ) : (
                    <span style={{ color: tokens.colorNeutralForeground2 }}>
                      {selectedAmendmentRequest?.requestId ?? 'Select a request to continue.'}
                    </span>
                  )}
                  {generateAmendmentRequestId && amendmentRequestIdPreviewIsCurrent && (
                    <span style={{ color: tokens.colorNeutralForeground2 }}>
                      Based on lodging request {amendmentRequestIdPreview.templateRequestId}
                    </span>
                  )}
                </div>
              </div>
              {generateAmendmentRequestId && previewAmendmentRequestId.isError && (
                <MessageBar intent="error">
                  <MessageBarBody>{getErrorMessage(previewAmendmentRequestId.error)}</MessageBarBody>
                </MessageBar>
              )}

              <MessageBar intent="info">
                <MessageBarBody>Extensions can extend the stay and reduce rooms, but cannot add rooms. Create a new Contract to add rooms.</MessageBarBody>
              </MessageBar>

              <div className={styles.datesGrid}>
                <div className={styles.dateField}>
                  <Field label="Start Date of Contract" required validationState={amendmentStartError ? 'error' : 'none'}>
                    <Input
                      type="date"
                      value={amendmentStartDate}
                      readOnly={amendmentActionType === 'Extension'}
                      onChange={(_, data) => setAmendmentStartDate(data.value)}
                    />
                  </Field>
                  <div className={styles.dateValidationMessage} role="status" aria-live="polite">
                    {amendmentStartError}
                  </div>
                </div>
                <div className={styles.dateField}>
                  <Field
                    label="End Date of Contract"
                    required
                    validationState={amendmentEndError ? 'error' : 'none'}
                  >
                    <Input type="date" value={amendmentEndDate} onChange={(_, data) => setAmendmentEndDate(data.value)} />
                  </Field>
                  <div className={styles.dateValidationMessage} role="status" aria-live="polite">
                    {amendmentEndError}
                  </div>
                </div>
              </div>

              <div className={styles.roomChanges}>
                <span className={styles.roomChangesLabel}>Rooms to Cancel:</span>
                <Field label={`ADA (max ${creatingAmendmentFor?.adaRoomCount ?? 0})`}>
                  <Input type="number" min={0} max={creatingAmendmentFor?.adaRoomCount ?? 0} value={String(amendmentRoomChanges.adaCancel)} onChange={(_, data) => setAmendmentRoomChanges((c) => ({ ...c, adaCancel: Math.min(creatingAmendmentFor?.adaRoomCount ?? 0, Math.max(0, Number(data.value) || 0)) }))} />
                </Field>
                <Field label={`Single (max ${creatingAmendmentFor?.singleRoomCount ?? 0})`}>
                  <Input type="number" min={0} max={creatingAmendmentFor?.singleRoomCount ?? 0} value={String(amendmentRoomChanges.singleCancel)} onChange={(_, data) => setAmendmentRoomChanges((c) => ({ ...c, singleCancel: Math.min(creatingAmendmentFor?.singleRoomCount ?? 0, Math.max(0, Number(data.value) || 0)) }))} />
                </Field>
                <Field label={`Double (max ${creatingAmendmentFor?.doubleRoomCount ?? 0})`}>
                  <Input type="number" min={0} max={creatingAmendmentFor?.doubleRoomCount ?? 0} value={String(amendmentRoomChanges.doubleCancel)} onChange={(_, data) => setAmendmentRoomChanges((c) => ({ ...c, doubleCancel: Math.min(creatingAmendmentFor?.doubleRoomCount ?? 0, Math.max(0, Number(data.value) || 0)) }))} />
                </Field>
                <Field label={`Conference (max ${creatingAmendmentFor?.conferenceRoomCount ?? 0})`}>
                  <Input type="number" min={0} max={creatingAmendmentFor?.conferenceRoomCount ?? 0} value={String(amendmentRoomChanges.conferenceCancel)} onChange={(_, data) => setAmendmentRoomChanges((c) => ({ ...c, conferenceCancel: Math.min(creatingAmendmentFor?.conferenceRoomCount ?? 0, Math.max(0, Number(data.value) || 0)) }))} />
                </Field>
              </div>

              {amendmentRoomChangeSummary && <div className={styles.changeSummary}>Change description will include: {amendmentRoomChangeSummary}</div>}
              <Field label="Additional Change Description">
                <Textarea value={amendmentDescription} onChange={(_, data) => setAmendmentDescription(data.value)} rows={3} />
              </Field>
            </DialogContent>
            <DialogActions className={styles.amendFooter}>
              <DialogTrigger disableButtonEnhancement>
                <Button className={styles.amendFooterButton} appearance="secondary">Cancel</Button>
              </DialogTrigger>
              <Button
                className={styles.amendFooterButton}
                appearance="primary"
                disabled={(!generateAmendmentRequestId && !amendmentLodgingRequestId) || (generateAmendmentRequestId && (!amendmentRequestIdPreviewIsCurrent || !amendmentRequestIdValue.trim())) || !!amendmentStartError || !!amendmentEndError || (generateAmendmentRequestId && !amendmentEffectiveDate) || previewAmendment.isPending}
                onClick={() => {
                  if (!creatingAmendmentFor) return;
                  const request = {
                      contractId: creatingAmendmentFor.id,
                      dto: {
                        lodgingRequestId: amendmentLodgingRequestId ? Number(amendmentLodgingRequestId) : null,
                        actionType: amendmentActionType,
                        changeDescription: amendmentDescription,
                        startDate: amendmentStartDate,
                        endDate: amendmentEndDate,
                        generateNewRequestId: generateAmendmentRequestId,
                        roomDeltaSingle: -amendmentRoomChanges.singleCancel,
                        roomDeltaDouble: -amendmentRoomChanges.doubleCancel,
                        roomDeltaAda: -amendmentRoomChanges.adaCancel,
                        roomDeltaConference: -amendmentRoomChanges.conferenceCancel,
                        effectiveDate: amendmentEffectiveDate || null,
                        generatedRequestId: generateAmendmentRequestId ? amendmentRequestIdValue.trim() : null,
                      },
                  };
                  onBeforePreview();
                  previewAmendment.mutate(request, { onSuccess: (contract) => onPreviewed({ ...request, contract }) });
                }}
              >
                {amendmentActionType}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
  );
}
