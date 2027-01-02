import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  Field,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';

const useStyles = makeStyles({
  // The remove-document dialog is red in every theme (not the brand color) to mark it as destructive.
  dangerSurface: { border: `2px solid ${tokens.colorPaletteRedBorder2}` },
  dangerTitle: { color: `${tokens.colorPaletteRedForeground1} !important` },
  dangerButton: {
    backgroundColor: tokens.colorPaletteRedBackground3,
    color: tokens.colorNeutralForegroundOnBrand,
    ':hover': { backgroundColor: tokens.colorPaletteRedForeground1, color: tokens.colorNeutralForegroundOnBrand },
    ':active': { backgroundColor: tokens.colorPaletteRedForeground1, color: tokens.colorNeutralForegroundOnBrand },
  },
});

interface SigningTarget {
  id: number;
  label: string;
}

interface GenerateSigningDocumentDialogProps {
  /** The contract to generate for (closed while null). The caller keys the dialog by the contract so the notes start empty each time. */
  target: SigningTarget | null;
  isPending: boolean;
  onClose: () => void;
  onGenerate: (notes: string | undefined) => void;
}

export function GenerateSigningDocumentDialog({ target, isPending, onClose, onGenerate }: GenerateSigningDocumentDialogProps) {
  const [notes, setNotes] = useState('');
  return (
    <Dialog open={!!target} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>Generate contract {target?.label}</ThemedDialogTitle>
          <DialogContent>
            <Field label="Additional notes" hint="Optional. Shown in the notes section of the document. Plain text only.">
              <Textarea value={notes} onChange={(_, d) => setNotes(d.value)} rows={5} resize="vertical" />
            </Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={isPending} onClick={() => onGenerate(notes.trim() || undefined)}>
              Generate
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

interface RemoveSigningDocumentDialogProps {
  target: SigningTarget | null;
  isPending: boolean;
  onClose: () => void;
  onRemove: () => void;
}

export function RemoveSigningDocumentDialog({ target, isPending, onClose, onRemove }: RemoveSigningDocumentDialogProps) {
  const styles = useStyles();
  return (
    <Dialog open={!!target} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface className={styles.dangerSurface}>
        <DialogBody>
          <ThemedDialogTitle className={styles.dangerTitle} style={{ color: tokens.colorPaletteRedForeground1 }}>Remove signing document?</ThemedDialogTitle>
          <DialogContent>
            This archives the draft for contract {target?.label} in the signing tool and clears its link, so a new document can be generated.
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" className={styles.dangerButton} disabled={isPending} onClick={onRemove}>
              Remove document
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
