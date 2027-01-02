import { useState } from 'react';
import {
  Body1Strong, Button, Caption1, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, MessageBar, MessageBarBody, Spinner,
  Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, Tooltip, makeStyles,
} from '@fluentui/react-components';
import { AddRegular, DeleteRegular, EditRegular } from '@fluentui/react-icons';
import { getErrorMessage } from '../../api/errors';
import type { ContractTemplate } from '../../api/types';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { ContractTemplateFormDialog } from './ContractTemplateFormDialog';
import { usedForLabel } from './contractTemplateForm';
import { useContractTemplates, useDeleteContractTemplate } from './contractTemplates.api';

const useStyles = makeStyles({
  section: { display: 'flex', flexDirection: 'column', gap: '8px' },
  add: { alignSelf: 'flex-start' },
  actions: { width: '80px' },
  text: { overflowWrap: 'anywhere' },
});

/** The chosen signing tool's contract templates. Each change is saved on its own, whether or not the tool is switched on yet. */
export function ContractTemplatesSection({ provider }: { provider: string }) {
  const styles = useStyles();
  const { data, isLoading, isError } = useContractTemplates(provider);
  const remove = useDeleteContractTemplate();
  const [editing, setEditing] = useState<ContractTemplate | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ContractTemplate | null>(null);

  return (
    <section className={styles.section} aria-label={`${provider} templates`}>
      <Body1Strong>{provider} templates</Body1Strong>
      <Caption1>Each contract document is created from the template that fits it. Templates are saved as soon as you add, edit or delete them.</Caption1>
      {isLoading && <Spinner size="small" label="Loading templates..." />}
      {isError && <MessageBar intent="error"><MessageBarBody>Couldn&apos;t load the templates.</MessageBarBody></MessageBar>}
      {data?.length === 0 && <Caption1>No templates yet.</Caption1>}
      {data && data.length > 0 && (
        <Table aria-label={`${provider} templates`}>
          <TableHeader>
            <TableRow>
              <TableHeaderCell className={styles.actions} aria-label="Actions" />
              <TableHeaderCell>Template</TableHeaderCell>
              <TableHeaderCell>Used for</TableHeaderCell>
              <TableHeaderCell>Description</TableHeaderCell>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((t) => (
              <TableRow key={t.id}>
                <TableCell className={styles.actions}>
                  <Tooltip content={`Edit template ${t.templateName}`} relationship="label">
                    <Button appearance="subtle" size="small" icon={<EditRegular />} onClick={() => setEditing(t)} />
                  </Tooltip>
                  <Tooltip content={`Delete template ${t.templateName}`} relationship="label">
                    <Button appearance="subtle" size="small" icon={<DeleteRegular />} onClick={() => { remove.reset(); setDeleting(t); }} />
                  </Tooltip>
                </TableCell>
                <TableCell className={styles.text} title={`Template ID: ${t.templateId}`}>{t.templateName}</TableCell>
                <TableCell>{usedForLabel(t.usedFor)}</TableCell>
                <TableCell className={styles.text}>{t.description}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Button className={styles.add} icon={<AddRegular />} onClick={() => setEditing('new')}>Add template</Button>

      {editing && <ContractTemplateFormDialog provider={provider} template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <Dialog open={!!deleting} onOpenChange={(_, d) => !d.open && setDeleting(null)}>
        <DialogSurface>
          <DialogBody>
            <ThemedDialogTitle>Delete template?</ThemedDialogTitle>
            <DialogContent>
              {remove.isError && <MessageBar intent="error"><MessageBarBody>{getErrorMessage(remove.error)}</MessageBarBody></MessageBar>}
              This removes {deleting?.templateName} and its field mapping from the app. The template stays in {provider}, and so do documents made from it.
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setDeleting(null)}>Cancel</Button>
              <Button appearance="primary" disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}>
                Delete template
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </section>
  );
}
