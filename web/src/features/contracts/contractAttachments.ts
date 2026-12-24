/** Documents and links queued on the Contract screen. Nothing is written until the Contract's Save is clicked. */
export interface ContractAttachmentChanges {
  uploads: { file: File; adminOnly: boolean; category?: string }[];
  removedDocumentIds: number[];
  newLinks: { name: string; url: string; adminOnly: boolean }[];
  removedLinkIds: number[];
  /** Saved documents and links switched between Admins only and visible to all. */
  documentVisibility?: { documentId: number; adminOnly: boolean }[];
  linkVisibility?: { linkId: number; adminOnly: boolean }[];
}

export const NO_ATTACHMENT_CHANGES: ContractAttachmentChanges = {
  uploads: [],
  removedDocumentIds: [],
  newLinks: [],
  removedLinkIds: [],
};

/** The writes the Contract screen needs; the page passes in the mutations it already has. */
export interface ContractAttachmentApi {
  uploadDocument: (args: { contractId: number; file: File; adminOnly: boolean; category?: string }) => Promise<unknown>;
  setDocumentAdminOnly?: (args: { contractId: number; documentId: number; adminOnly: boolean }) => Promise<unknown>;
  setLinkAdminOnly?: (args: { contractId: number; linkId: number; adminOnly: boolean }) => Promise<unknown>;
  deleteDocument: (args: { contractId: number; documentId: number }) => Promise<unknown>;
  createLink: (args: { contractId: number; name: string; url: string; adminOnly: boolean }) => Promise<unknown>;
  deleteLink: (args: { contractId: number; linkId: number }) => Promise<unknown>;
}

/** Writes the queued changes in order: removals first, then additions. Stops at the first failure so the error is shown. */
export async function applyContractAttachments(contractId: number, changes: ContractAttachmentChanges, api: ContractAttachmentApi): Promise<void> {
  for (const documentId of changes.removedDocumentIds) await api.deleteDocument({ contractId, documentId });
  for (const linkId of changes.removedLinkIds) await api.deleteLink({ contractId, linkId });
  for (const change of changes.documentVisibility ?? []) await api.setDocumentAdminOnly?.({ contractId, ...change });
  for (const change of changes.linkVisibility ?? []) await api.setLinkAdminOnly?.({ contractId, ...change });
  for (const upload of changes.uploads) await api.uploadDocument({ contractId, ...upload });
  for (const link of changes.newLinks) await api.createLink({ contractId, ...link });
}
