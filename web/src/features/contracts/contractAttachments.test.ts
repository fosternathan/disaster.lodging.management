import { describe, expect, it, vi } from 'vitest'
import { applyContractAttachments, NO_ATTACHMENT_CHANGES, type ContractAttachmentApi } from './contractAttachments'

function fakeApi() {
  const calls: string[] = []
  const api: ContractAttachmentApi = {
    uploadDocument: vi.fn(async (a) => { calls.push(`upload:${a.file.name}:${a.adminOnly}`) }),
    deleteDocument: vi.fn(async (a) => { calls.push(`deleteDoc:${a.documentId}`) }),
    createLink: vi.fn(async (a) => { calls.push(`link:${a.name}:${a.url}:${a.adminOnly}`) }),
    deleteLink: vi.fn(async (a) => { calls.push(`deleteLink:${a.linkId}`) }),
  }
  return { api, calls }
}

describe('applyContractAttachments', () => {
  it('writes nothing when no changes are queued', async () => {
    const { api, calls } = fakeApi()
    await applyContractAttachments(9, NO_ATTACHMENT_CHANGES, api)
    expect(calls).toEqual([])
  })

  it('applies removals before additions, against the given Contract', async () => {
    const { api, calls } = fakeApi()
    const file = new File(['x'], 'terms.pdf')

    await applyContractAttachments(9, {
      uploads: [{ file, adminOnly: true }],
      removedDocumentIds: [4],
      newLinks: [{ name: 'Folder', url: 'https://x.org', adminOnly: false }],
      removedLinkIds: [7],
    }, api)

    expect(calls).toEqual(['deleteDoc:4', 'deleteLink:7', 'upload:terms.pdf:true', 'link:Folder:https://x.org:false'])
    expect(api.deleteDocument).toHaveBeenCalledWith({ contractId: 9, documentId: 4 })
    expect(api.createLink).toHaveBeenCalledWith({ contractId: 9, name: 'Folder', url: 'https://x.org', adminOnly: false })
  })

  it('stops at the first failure so the error is reported and later writes are not made', async () => {
    const { api } = fakeApi()
    vi.mocked(api.deleteDocument).mockRejectedValueOnce(new Error('gone'))

    await expect(applyContractAttachments(9, { ...NO_ATTACHMENT_CHANGES, removedDocumentIds: [4], newLinks: [{ name: 'A', url: 'https://a.org', adminOnly: false }] }, api))
      .rejects.toThrow('gone')
    expect(api.createLink).not.toHaveBeenCalled()
  })
})
