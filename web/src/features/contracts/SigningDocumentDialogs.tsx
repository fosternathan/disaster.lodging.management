import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  Field,
  MessageBar,
  MessageBarBody,
  Option,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import { Dropdown } from '../../components/Dropdown';
import { usedForLabel } from '../settings/contractTemplateForm';
import { useContractSigningTemplates } from './contracts.api';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';

const useStyles = makeStyles({
  // The remove-document dialog is red in every theme (not the brand color) to mark it as destructive.
  dangerSurface: { border: `2px solid ${tokens.colorPaletteRedBorder2}` },
  content: { display: 'flex', flexDirection: 'column', gap: '12px' },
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
  /** The contract to generate for (closed while null). The caller keys the dialog by the contract so the notes and the choice of template start over each time. */
  target: SigningTarget | null;
  isPending: boolean;
  onClose: () => void;
  onGenerate: (notes: string | undefined, contractTemplateId: number | undefined) => void;
}

export function GenerateSigningDocumentDialog({ target, isPending, onClose, onGenerate }: GenerateSigningDocumentDialogProps) {
  const styles = useStyles();
  const [notes, setNotes] = useState('');
  const [chosenId, setChosenId] = useState<number>();
  const { data: options, isLoading, isError, error } = useContractSigningTemplates(target?.id);
  const templates = options?.templates ?? [];
  const template = templates.find((t) => t.id === (chosenId ?? options?.suggestedId));
  return (
    <Dialog open={!!target} onOpenChange={(_, data) => !data.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <ThemedDialogTitle>Generate contract {target?.label}</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {isError && <MessageBar intent="error" layout="multiline"><MessageBarBody>{getErrorMessage(error)}</MessageBarBody></MessageBar>}
            {options && templates.length === 0 && (
              <MessageBar intent="warning" layout="multiline">
                <MessageBarBody>No {options.provider} templates are set up. Add one under Signing Provider on the Settings page.</MessageBarBody>
              </MessageBar>
            )}
            {options && templates.length > 0 && (
              <Field label="Template" required hint={template?.description ?? `This document is for: ${usedForLabel(options.usedFor)}.`}>
                <Dropdown
                  placeholder="Choose a template"
                  value={template ? `${template.templateName} (${usedForLabel(template.usedFor)})` : ''}
                  selectedOptions={template ? [String(template.id)] : []}
                  onOptionSelect={(_, d) => d.optionValue && setChosenId(Number(d.optionValue))}
                >
                  {templates.map((t) => <Option key={t.id} value={String(t.id)}>{`${t.templateName} (${usedForLabel(t.usedFor)})`}</Option>)}
                </Dropdown>
              </Field>
            )}
            <Field label="Additional notes" hint="Optional. Shown in the notes section of the document. Plain text only.">
              <Textarea value={notes} onChange={(_, d) => setNotes(d.value)} rows={5} resize="vertical" />
            </Field>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={isPending || isLoading || isError || (!!options && !template)} onClick={() => onGenerate(notes.trim() || undefined, template?.id)}>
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
