import { useState } from 'react';
import {
  Body1Strong, Button, Caption1, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, Field, MessageBar, MessageBarBody,
  Option, OptionGroup, Spinner, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow, Textarea, makeStyles,
} from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import type { ContractTemplate, SigningTemplateField, SigningValue } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';
import { ThemedDialogTitle } from '../../components/ThemedDialogTitle';
import { useSaveContractTemplate, useSigningTemplateFields, useSigningTemplates, useSigningValues } from './contractTemplates.api';
import { fieldRows, formProblem, groupValues, TEMPLATE_USES, toForm, toRequest, unusedMappings, usedForLabel, valueLabel } from './contractTemplateForm';

const useStyles = makeStyles({
  surface: { maxWidth: '900px', width: '90vw' },
  content: { display: 'flex', flexDirection: 'column', gap: '12px' },
  name: { overflowWrap: 'anywhere' },
  options: { maxHeight: '340px' },
  value: { width: '100%', minWidth: 0 },
});

interface Props {
  provider: string;
  /** The template to edit; null adds one. The caller mounts the dialog each time it opens, so it starts from this. */
  template: ContractTemplate | null;
  onClose: () => void;
}

/** Adds or edits a contract template: which one it is in the signing tool, what it is for, and what fills each of its fields. */
export function ContractTemplateFormDialog({ provider, template, onClose }: Props) {
  const styles = useStyles();
  const [form, setForm] = useState(() => toForm(template));
  const templates = useSigningTemplates(provider);
  const fields = useSigningTemplateFields(provider, form.templateId);
  const { data: values = [] } = useSigningValues();
  const save = useSaveContractTemplate();

  const change = (next: Partial<typeof form>) => setForm((current) => ({ ...current, ...next }));
  const choose = (id: string) => change({ templateId: id, templateName: templates.data?.find((t) => t.id === id)?.name ?? id });
  const map = (field: string, value: string) => setForm((current) => {
    const mapping = { ...current.mapping };
    if (value) mapping[field] = value;
    else delete mapping[field];
    return { ...current, mapping };
  });

  const currentName = templates.data?.find((t) => t.id === form.templateId)?.name ?? form.templateName;
  const missing = templates.data && form.templateId !== '' && !templates.data.some((t) => t.id === form.templateId);
  const unused = fields.data ? unusedMappings(form.mapping, fields.data) : [];
  const submit = () =>
    save.mutate({ id: template?.id, template: toRequest(provider, { ...form, templateName: currentName }, fields.data) }, { onSuccess: onClose });

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <ThemedDialogTitle>{template ? 'Edit' : 'Add'} {provider} template</ThemedDialogTitle>
          <DialogContent className={styles.content}>
            {save.isError && <Problem text={getErrorMessage(save.error)} />}
            {templates.isError && <Problem text={`The templates could not be read from ${provider}. ${getErrorMessage(templates.error)}`} />}
            <Field
              label="Template"
              required
              hint={form.templateId ? `Template ID: ${form.templateId}` : undefined}
              validationState={missing ? 'warning' : 'none'}
              validationMessage={missing ? `${provider} no longer lists this template.` : undefined}
            >
              <Dropdown
                placeholder={templates.isLoading ? 'Loading templates...' : 'Choose a template'}
                value={currentName}
                selectedOptions={form.templateId ? [form.templateId] : []}
                onOptionSelect={(_, d) => d.optionValue && choose(d.optionValue)}
              >
                {(templates.data ?? []).map((t) => <Option key={t.id} value={t.id}>{t.name}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Used for" required hint="The kind of contract this template is picked for when a document is generated.">
              <Dropdown
                value={usedForLabel(form.usedFor)}
                selectedOptions={form.usedFor ? [form.usedFor] : []}
                onOptionSelect={(_, d) => d.optionValue && change({ usedFor: d.optionValue })}
              >
                {TEMPLATE_USES.map((u) => <Option key={u.value} value={u.value}>{u.label}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Description">
              <Textarea rows={2} maxLength={500} value={form.description} onChange={(_, d) => change({ description: d.value })} />
            </Field>

            {form.templateId !== '' && (
              <>
                <Body1Strong>Field mapping</Body1Strong>
                <Caption1>Fields whose names match one of the app&apos;s are filled automatically. Choose a system field to fill the others, or to replace an automatic match.</Caption1>
                {fields.isLoading && <Spinner size="small" label="Loading fields..." />}
                {fields.isError && <Problem text={`The template's fields could not be read. Its saved mapping is kept. ${getErrorMessage(fields.error)}`} />}
                {unused.length > 0 && (
                  <MessageBar intent="warning" layout="multiline">
                    <MessageBarBody>Saving removes the mapping of fields this template does not have: {unused.join(', ')}.</MessageBarBody>
                  </MessageBar>
                )}
                {fields.data && <FieldTable fields={fieldRows(fields.data)} mapping={form.mapping} values={values} onMap={map} />}
              </>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>Cancel</Button>
            <Button appearance="primary" disabled={save.isPending || fields.isLoading || formProblem(form) !== null} onClick={submit}>Save template</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function Problem({ text }: { text: string }) {
  return <MessageBar intent="error" layout="multiline"><MessageBarBody>{text}</MessageBarBody></MessageBar>;
}

interface FieldTableProps {
  fields: SigningTemplateField[];
  mapping: Record<string, string>;
  values: SigningValue[];
  onMap: (field: string, value: string) => void;
}

function FieldTable({ fields, mapping, values, onMap }: FieldTableProps) {
  const styles = useStyles();
  const groups = groupValues(values);
  if (fields.length === 0) return <Caption1>This template has no fields or variables.</Caption1>;
  return (
    <Table aria-label="Template fields" size="small">
      <TableHeader>
        <TableRow>
          <TableHeaderCell>Template field</TableHeaderCell>
          <TableHeaderCell>Type</TableHeaderCell>
          <TableHeaderCell>System field</TableHeaderCell>
        </TableRow>
      </TableHeader>
      <TableBody>
        {fields.map((field) => {
          const automatic = field.appValue ? `Automatic (${valueLabel(field.appValue, values)})` : 'Not filled';
          const mapped = mapping[field.name] ?? '';
          return (
            <TableRow key={field.name}>
              <TableCell className={styles.name}>{field.name}</TableCell>
              <TableCell>{field.type}{field.role ? ` (${field.role})` : ''}</TableCell>
              <TableCell>
                {field.fillable ? (
                  <Dropdown
                    className={styles.value}
                    listbox={{ className: styles.options }}
                    aria-label={`System field for ${field.name}`}
                    value={mapped ? valueLabel(mapped, values) : automatic}
                    selectedOptions={[mapped]}
                    onOptionSelect={(_, d) => d.optionValue !== undefined && onMap(field.name, d.optionValue)}
                  >
                    <Option value="">{automatic}</Option>
                    {groups.map((g) => (
                      <OptionGroup key={g.group} label={g.group}>
                        {g.values.map((v) => <Option key={v.name} value={v.name}>{v.label}</Option>)}
                      </OptionGroup>
                    ))}
                  </Dropdown>
                ) : <Caption1>Completed in the document</Caption1>}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
