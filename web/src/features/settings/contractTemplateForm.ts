import type { ContractTemplate, SigningTemplateField, SigningValue, UpsertContractTemplate } from '../../api/types';

/** What a template can be used for, as the API names it and as it is shown. */
export const TEMPLATE_USES = [
  { value: 'New', label: 'New contract' },
  { value: 'Modification', label: 'Modification' },
  { value: 'Extension', label: 'Extension' },
  { value: 'Cancellation', label: 'Cancellation' },
  { value: 'Amendment', label: 'Any amendment without its own template' },
] as const;

export const usedForLabel = (use: string) => TEMPLATE_USES.find((u) => u.value === use)?.label ?? use;

export interface TemplateForm {
  templateId: string;
  templateName: string;
  description: string;
  usedFor: string;
  /** Template field name to app value name; only the fields an admin mapped. */
  mapping: Record<string, string>;
}

export const toForm = (template: ContractTemplate | null): TemplateForm => ({
  templateId: template?.templateId ?? '',
  templateName: template?.templateName ?? '',
  description: template?.description ?? '',
  usedFor: template?.usedFor ?? '',
  mapping: Object.fromEntries((template?.fieldMappings ?? []).map((m) => [m.field, m.value])),
});

/** What is missing before the form can be saved; null when nothing is. */
export const formProblem = (form: TemplateForm) =>
  !form.templateId ? 'Choose a template.' : !form.usedFor ? 'Choose what the template is used for.' : null;

/** One row per field name. A name can repeat on a template; it gets one value, so a copy the app can fill is the one shown. */
export function fieldRows(fields: SigningTemplateField[]): SigningTemplateField[] {
  const rows = new Map<string, SigningTemplateField>();
  for (const field of fields) {
    const seen = rows.get(field.name);
    if (!seen || (!seen.fillable && field.fillable)) rows.set(field.name, field);
  }
  return [...rows.values()];
}

/** Mapped names the template does not have (any more) as a field the app can fill. */
export function unusedMappings(mapping: Record<string, string>, fields: SigningTemplateField[]): string[] {
  const names = new Set(fields.filter((f) => f.fillable).map((f) => f.name));
  return Object.keys(mapping).filter((name) => !names.has(name));
}

/** What to send. Mappings for fields the template does not have are dropped, unless its fields could not be read. */
export function toRequest(provider: string, form: TemplateForm, fields: SigningTemplateField[] | undefined): UpsertContractTemplate {
  const unused = new Set(fields ? unusedMappings(form.mapping, fields) : []);
  return {
    provider,
    templateId: form.templateId,
    templateName: form.templateName,
    description: form.description.trim() || null,
    usedFor: form.usedFor,
    fieldMappings: Object.entries(form.mapping).filter(([field]) => !unused.has(field)).map(([field, value]) => ({ field, value })),
  };
}

/** The values under their group headings, in the order the API lists them. */
export function groupValues(values: SigningValue[]): { group: string; values: SigningValue[] }[] {
  const groups = new Map<string, SigningValue[]>();
  for (const value of values) groups.set(value.group, [...(groups.get(value.group) ?? []), value]);
  return [...groups].map(([group, items]) => ({ group, values: items }));
}

/** How a value reads outside its group heading. Names the list leaves out (other spellings of the same values) are shown as they are. */
export function valueLabel(name: string, values: SigningValue[]): string {
  const value = values.find((v) => v.name === name);
  return value ? `${value.group}: ${value.label}` : name;
}
