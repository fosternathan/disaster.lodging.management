import { useState } from 'react';
import { Button, Divider, Field, Input, MessageBar, MessageBarBody, Option } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import type { AppSetting } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';
import { ContractTemplatesSection } from './ContractTemplatesSection';
import { useSigningProviders } from './contractTemplates.api';
import { useUpdateAppSettings } from './settings.api';
import { settingsForTool, SIGNING_TOOLS, signingUpdates } from './signingSettings';

interface Props {
  provider: AppSetting;
  settings: AppSetting[];
  onClose: () => void;
}

/**
 * Chooses the signing tool and, below the choice, edits the chosen tool's settings and templates. Save covers the choice and the
 * settings and leaves the editor open; templates are saved on their own. The tools' credentials are in Key Vault, so they are not here.
 */
export function SigningProviderEditor({ provider, settings, onClose }: Props) {
  const update = useUpdateAppSettings();
  const { data: providers } = useSigningProviders();
  const [tool, setTool] = useState(provider.value || SIGNING_TOOLS[0]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [saved, setSaved] = useState(false);

  const updates = signingUpdates(settings, provider, tool, drafts);
  const missing = providers?.find((p) => p.name === tool)?.missing ?? [];
  const change = (id: number, value: string) => {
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
          <Input value={drafts[s.id] ?? s.value} onChange={(_, d) => change(s.id, d.value)} />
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
