import type { AppSetting } from '../../api/types';

export const SIGNING_PROVIDER_KEY = 'DocumentSigningProvider';

/** The signing tools and the settings that belong to each, in the order they are shown. The first tool is the default, as in the API. */
const TOOL_SETTINGS: Record<string, string[]> = {
  // PandaDoc's DocumentSigning* keys predate DocuSign.
  PandaDoc: ['DocumentSigningContractTemplateId', 'DocumentSigningAmendmentTemplateId', 'DocumentSigningRecipientRole', 'PandaDocFieldMapping'],
  DocuSign: ['DocuSignContractTemplateId', 'DocuSignAmendmentTemplateId', 'DocuSignRecipientRole', 'DocuSignFieldMapping'],
};
const TOOL_KEYS = new Set(Object.values(TOOL_SETTINGS).flat());

export const SIGNING_TOOLS = Object.keys(TOOL_SETTINGS);

/** Settings entered on several lines. */
export const isFieldMapping = (key: string) => key.endsWith('FieldMapping');

/** Whether a setting belongs to one signing tool, so it is edited under Signing Provider instead of having its own row. */
export const isSigningToolSetting = (key: string) => TOOL_KEYS.has(key);

/** One tool's settings, in display order. */
export const settingsForTool = (settings: AppSetting[], tool: string) =>
  (TOOL_SETTINGS[tool] ?? []).flatMap((key) => settings.filter((s) => s.key === key));

/**
 * What to save: the chosen tool's changed settings, then the tool itself if it changed. The tool goes last so that it is only
 * switched on once its settings were accepted. Edits to the tool that was not chosen are left out.
 */
export function signingUpdates(settings: AppSetting[], provider: AppSetting, tool: string, drafts: Record<number, string>) {
  const updates = settingsForTool(settings, tool)
    .filter((s) => drafts[s.id] !== undefined && drafts[s.id] !== s.value)
    .map((s) => ({ id: s.id, value: drafts[s.id] }));
  return tool === provider.value ? updates : [...updates, { id: provider.id, value: tool }];
}
