import { useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, Input, MessageBar, MessageBarBody,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { getErrorMessage } from '../../api/errors';
import type { Contract } from '../../api/types';
import { todayIso } from '../reports/accrualReport';
import { useDuplicateContract, useSetSignedDates } from './contracts.api';
import { formatContractVersion } from '../../api/labels';

/** Records the date the hotel and the Red Cross signed (the contract becomes Executed), or marks it not signed. */
export function SignedDatesDialog({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const save = useSetSignedDates();
  const [hotel, setHotel] = useState(contract.hotelSignedDate ?? '');
  const [redCross, setRedCross] = useState(contract.redCrossSignedDate ?? '');
  const today = todayIso();
  const valid = !!hotel && !!redCross && hotel <= today && redCross <= today;
  const signed = !!contract.hotelSignedDate;

  return (
    <Dialog open onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>Signed dates for contract {formatContractVersion(contract.contractId, contract.version)}</ThemedDialogTitle>
          <DialogContent>
            {save.isError && (
              <MessageBar intent="error">
                <MessageBarBody>{getErrorMessage(save.error)}</MessageBarBody>
              </MessageBar>
            )}
            <Field label="Hotel signed on">
              <Input type="date" aria-label="Hotel signed on" max={today} value={hotel} onChange={(_, d) => setHotel(d.value)} />
            </Field>
            <Field label="Red Cross signed on">
              <Input type="date" aria-label="Red Cross signed on" max={today} value={redCross} onChange={(_, d) => setRedCross(d.value)} />
            </Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            {signed && (
              <Button appearance="secondary" disabled={save.isPending} onClick={() => save.mutate({ id: contract.id, dates: null }, { onSuccess: onClose })}>
                Mark not signed
              </Button>
            )}
            <Button
              appearance="primary"
              disabled={!valid || save.isPending}
              onClick={() => save.mutate({ id: contract.id, dates: { hotelSignedDate: hotel, redCrossSignedDate: redCross } }, { onSuccess: onClose })}
            >
              Save
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

/** A new version with the same terms from a new start date; the current version ends that day and its requests move over. */
export function DuplicateContractDialog({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const duplicate = useDuplicateContract();
  const [startDate, setStartDate] = useState(contract.startDate);
  const valid = startDate >= contract.startDate && startDate <= contract.endDate;

  return (
    <Dialog open onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>Duplicate contract {formatContractVersion(contract.contractId, contract.version)}</ThemedDialogTitle>
          <DialogContent>
            {duplicate.isError && (
              <MessageBar intent="error">
                <MessageBarBody>{getErrorMessage(duplicate.error)}</MessageBarBody>
              </MessageBar>
            )}
            <Field
              label="New start date"
              validationMessage={valid ? undefined : `Choose a date from ${contract.startDate} to ${contract.endDate}.`}
              hint="The new version keeps the rooms, rates and terms. This version ends on the new start date."
            >
              <Input type="date" aria-label="New start date" min={contract.startDate} max={contract.endDate} value={startDate} onChange={(_, d) => setStartDate(d.value)} />
            </Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={!valid || duplicate.isPending} onClick={() => duplicate.mutate({ id: contract.id, startDate }, { onSuccess: onClose })}>
              Duplicate
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
