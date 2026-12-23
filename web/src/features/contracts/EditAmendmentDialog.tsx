import { useState } from 'react';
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
  Textarea,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import type { ContractAmendment } from '../../api/types';
import { useUpdateContractAmendment } from './contracts.api';

interface EditAmendmentDialogProps {
  /** The amendment being edited (closed while null). The caller keys the dialog by the amendment so each opening starts from its saved values. */
  editing: { contractId: number; amendment: ContractAmendment } | null;
  onClose: () => void;
}

/** Edit an existing amendment's description and dates. */
export function EditAmendmentDialog({ editing: editingAmendment, onClose }: EditAmendmentDialogProps) {
  const updateAmendment = useUpdateContractAmendment();
  const [amendmentDescription, setAmendmentDescription] = useState(editingAmendment?.amendment.changeDescription ?? '');
  const [amendmentStartDate, setAmendmentStartDate] = useState(editingAmendment?.amendment.startDate ?? '');
  const [amendmentEndDate, setAmendmentEndDate] = useState(editingAmendment?.amendment.endDate ?? '');

  return (
    <Dialog open={!!editingAmendment} onOpenChange={(_, data) => !data.open && onClose()}>
        <DialogSurface>
          <DialogBody>
            <ThemedDialogTitle>Edit Amendment {editingAmendment?.amendment.amendmentId}</ThemedDialogTitle>
            <DialogContent style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {updateAmendment.isError && (
                <MessageBar intent="error">
                  <MessageBarBody>{getErrorMessage(updateAmendment.error)}</MessageBarBody>
                </MessageBar>
              )}
              <Field label="Change Description" required>
                <Textarea value={amendmentDescription} onChange={(_, d) => setAmendmentDescription(d.value)} rows={3} />
              </Field>
              <div style={{ display: 'flex', gap: 12 }}>
                <Field label="Start Date" style={{ flex: 1 }}>
                  <Input type="date" value={amendmentStartDate} onChange={(_, d) => setAmendmentStartDate(d.value)} />
                </Field>
                <Field label="End Date" style={{ flex: 1 }}>
                  <Input type="date" value={amendmentEndDate} onChange={(_, d) => setAmendmentEndDate(d.value)} />
                </Field>
              </div>
            </DialogContent>
            <DialogActions>
              <DialogTrigger disableButtonEnhancement>
                <Button appearance="secondary">Cancel</Button>
              </DialogTrigger>
              <Button
                appearance="primary"
                disabled={!amendmentDescription.trim() || amendmentEndDate < amendmentStartDate || updateAmendment.isPending}
                onClick={() =>
                  editingAmendment &&
                  updateAmendment.mutate(
                    {
                      contractId: editingAmendment.contractId,
                      amendmentId: editingAmendment.amendment.id,
                      changeDescription: amendmentDescription,
                      startDate: amendmentStartDate,
                      endDate: amendmentEndDate,
                    },
                    { onSuccess: () => onClose() },
                  )
                }
              >
                Save
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
  );
}
