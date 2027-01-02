import { useState } from 'react';
import { Button, Field, Input, MessageBar, MessageBarBody, Option, Textarea } from '@fluentui/react-components';
import { getErrorMessage } from '../../api/errors';
import type { AppSetting } from '../../api/types';
import { Dropdown } from '../../components/Dropdown';
import { useUpdateAppSettings } from './settings.api';
import { isFieldMapping, settingsForTool, SIGNING_TOOLS, signingUpdates } from './signingSettings';

interface Props {
  provider: AppSetting;
  settings: AppSetting[];
  onClose: () => void;
}

/** Chooses the signing tool and, below the choice, edits the settings of the tool that is chosen. One Save covers both. */
export function SigningProviderEditor({ provider, settings, onClose }: Props) {
  const update = useUpdateAppSettings();
  const [tool, setTool] = useState(provider.value || SIGNING_TOOLS[0]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  const save = () => {
    const updates = signingUpdates(settings, provider, tool, drafts);
    if (updates.length === 0) onClose();
    else update.mutate(updates, { onSuccess: onClose });
  };

  return (
    <>
      {update.isError && (
        <MessageBar intent="error">
          <MessageBarBody>{getErrorMessage(update.error)}</MessageBarBody>
        </MessageBar>
      )}
      <Field label="Signing Provider">
        <Dropdown value={tool} selectedOptions={[tool]} onOptionSelect={(_, d) => d.optionValue && setTool(d.optionValue)}>
          {SIGNING_TOOLS.map((name) => <Option key={name} value={name}>{name}</Option>)}
        </Dropdown>
      </Field>
      {settingsForTool(settings, tool).map((s) => {
        const value = drafts[s.id] ?? s.value;
        const change = (next: string) => setDrafts((all) => ({ ...all, [s.id]: next }));
        return (
          <Field key={s.id} label={s.displayName?.trim() || s.key} hint={s.description ?? undefined}>
            {isFieldMapping(s.key)
              ? <Textarea rows={4} value={value} onChange={(_, d) => change(d.value)} />
              : <Input value={value} onChange={(_, d) => change(d.value)} />}
          </Field>
        );
      })}
      <div style={{ display: 'flex', gap: 8 }}>
        <Button appearance="primary" disabled={update.isPending} onClick={save}>Save</Button>
        <Button appearance="secondary" onClick={onClose}>Cancel</Button>
      </div>
    </>
  );
}
