import { useState } from 'react';
import { Button, Divider, Field, Input, MessageBar, MessageBarBody, Option, Textarea } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import type { AppSetting } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';
import { ContractTemplatesSection } from './ContractTemplatesSection';
import { useSigningProviders } from './contractTemplates.api';
import { useUpdateAppSettings } from './settings.api';
import {
  DOCUSIGN_ENVIRONMENT_KEY, DOCUSIGN_ENVIRONMENTS, DOCUSIGN_PRIVATE_KEY, settingsForTool, SIGNING_TOOLS, signingUpdates, type SigningDrafts,
} from './signingSettings';

interface Props {
  provider: AppSetting;
  settings: AppSetting[];
  onClose: () => void;
}

/**
 * Chooses the signing tool and, below the choice, edits the chosen tool's sign-in details and templates. Save covers the choice and the
 * sign-in details and leaves the editor open, because the templates can only be listed once the sign-in details are saved.
 */
export function SigningProviderEditor({ provider, settings, onClose }: Props) {
  const update = useUpdateAppSettings();
  const { data: providers } = useSigningProviders();
  const [tool, setTool] = useState(provider.value || SIGNING_TOOLS[0]);
  const [drafts, setDrafts] = useState<SigningDrafts>({});
  const [saved, setSaved] = useState(false);

  const updates = signingUpdates(settings, provider, tool, drafts);
  const missing = providers?.find((p) => p.name === tool)?.missing ?? [];
  const change = (id: number, value: string | null) => {
    setSaved(false);
    setDrafts((all) => ({ ...all, [id]: value }));
  };
  const save = () => update.mutate(updates, { onSuccess: () => { setDrafts({}); setSaved(true); } });

  return (
    <>
      {update.isError && (
        <MessageBar intent="error">
          <MessageBarBody>{getErrorMessage(update.error)}</MessageBarBody>
        </MessageBar>
      )}
      <Field label="Signing Provider">
        <Dropdown value={tool} selectedOptions={[tool]} onOptionSelect={(_, d) => { if (d.optionValue) { setTool(d.optionValue); setSaved(false); } }}>
          {SIGNING_TOOLS.map((name) => <Option key={name} value={name}>{name}</Option>)}
        </Dropdown>
      </Field>
      {missing.length > 0 && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>Still needed: {missing.join(', ')}.</MessageBarBody>
        </MessageBar>
      )}
      {settingsForTool(settings, tool).map((s) => (
        <Field key={s.id} label={s.displayName?.trim() || s.key} hint={s.description ?? undefined}>
          {(field) => <SettingInput setting={s} draft={drafts[s.id]} field={field} onChange={(value) => change(s.id, value)} />}
        </Field>
      ))}
      {saved && <MessageBar intent="success"><MessageBarBody>Saved.</MessageBarBody></MessageBar>}
      <div style={{ display: 'flex', gap: 8 }}>
        <Button appearance="primary" disabled={update.isPending || updates.length === 0} onClick={save}>Save</Button>
        <Button appearance="secondary" onClick={onClose}>Close</Button>
      </div>
      <Divider />
      <ContractTemplatesSection key={tool} provider={tool} />
    </>
  );
}

interface SettingInputProps {
  setting: AppSetting;
  draft: string | null | undefined;
  /** The label and hint links Field gives its control. */
  field: object;
  onChange: (value: string | null) => void;
}

function SettingInput({ setting, draft, field, onChange }: SettingInputProps) {
  if (setting.key === DOCUSIGN_ENVIRONMENT_KEY) {
    const value = draft ?? setting.value;
    return (
      <Dropdown {...field} placeholder="Choose an environment" value={value} selectedOptions={value ? [value] : []} onOptionSelect={(_, d) => d.optionValue && onChange(d.optionValue)}>
        {DOCUSIGN_ENVIRONMENTS.map((name) => <Option key={name} value={name}>{name}</Option>)}
      </Dropdown>
    );
  }
  if (!setting.isSecret) return <Input {...field} value={draft ?? setting.value} onChange={(_, d) => onChange(d.value)} />;

  const placeholder = draft === null ? 'Removed when you save' : setting.value ? 'Saved. Enter a new value to replace it.' : 'Not set here';
  const shared = { ...field, placeholder, value: draft ?? '', autoComplete: 'off' };
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
      {setting.key === DOCUSIGN_PRIVATE_KEY
        ? <Textarea {...shared} style={{ flex: 1 }} rows={4} spellCheck={false} onChange={(_, d) => onChange(d.value)} />
        : <Input {...shared} style={{ flex: 1 }} type="password" autoComplete="new-password" onChange={(_, d) => onChange(d.value)} />}
      {setting.value && draft !== null && (
        <Button aria-label={`Remove the saved ${setting.displayName?.trim() || setting.key}`} onClick={() => onChange(null)}>Remove</Button>
      )}
    </div>
  );
}
