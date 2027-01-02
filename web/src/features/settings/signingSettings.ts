import type { AppSetting } from '../../api/types';

export const SIGNING_PROVIDER_KEY = 'DocumentSigningProvider';
export const DOCUSIGN_ENVIRONMENT_KEY = 'DocuSignEnvironment';
/** Entered on several lines: a PEM key. */
export const DOCUSIGN_PRIVATE_KEY = 'DocuSignPrivateKey';
export const DOCUSIGN_ENVIRONMENTS = ['Demo', 'Production'];

/** The signing tools and the settings that belong to each, in the order they are shown. The first tool is the default, as in the API. */
const TOOL_SETTINGS: Record<string, string[]> = {
  // DocumentSigningRecipientRole is PandaDoc's; it predates DocuSign.
  PandaDoc: ['PandaDocApiKey', 'DocumentSigningRecipientRole'],
  DocuSign: [DOCUSIGN_ENVIRONMENT_KEY, 'DocuSignIntegrationKey', 'DocuSignUserId', 'DocuSignAccountId', DOCUSIGN_PRIVATE_KEY, 'DocuSignRecipientRole'],
};
const TOOL_KEYS = new Set(Object.values(TOOL_SETTINGS).flat());

export const SIGNING_TOOLS = Object.keys(TOOL_SETTINGS);

/** Whether a setting belongs to one signing tool, so it is edited under Signing Provider instead of having its own row. */
export const isSigningToolSetting = (key: string) => TOOL_KEYS.has(key);

/** One tool's settings, in display order. */
export const settingsForTool = (settings: AppSetting[], tool: string) =>
  (TOOL_SETTINGS[tool] ?? []).flatMap((key) => settings.filter((s) => s.key === key));

/** Edited values by setting id. A saved secret is never sent to the browser: a blank draft keeps it, and null removes it. */
export type SigningDrafts = Record<number, string | null>;

function changedValue(setting: AppSetting, draft: string | null | undefined): string | undefined {
  if (draft === undefined) return undefined;
  if (setting.isSecret) return draft === null ? '' : draft.trim() || undefined;
  return draft === null || draft === setting.value ? undefined : draft;
}

/**
 * What to save: the chosen tool's changed settings, then the tool itself if it changed. The tool goes last so that it is only
 * switched on once its settings were accepted. Edits to the tool that was not chosen are left out.
 */
export function signingUpdates(settings: AppSetting[], provider: AppSetting, tool: string, drafts: SigningDrafts) {
  const updates = settingsForTool(settings, tool).flatMap((s) => {
    const value = changedValue(s, drafts[s.id]);
    return value === undefined ? [] : [{ id: s.id, value }];
  });
  return tool === provider.value ? updates : [...updates, { id: provider.id, value: tool }];
}
