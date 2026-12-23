import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ContractDocument, ContractLink } from '../../api/types'

const { auth, download } = vi.hoisted(() => ({
  auth: { isAdmin: true, canEdit: true },
  download: { mutate: vi.fn(), isError: false },
}))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('./contracts.api', () => ({ useDownloadContractDocument: () => download }))

import { ContractDocumentsTab } from './ContractDocumentsTab'
import { ContractLinksTab } from './ContractLinksTab'

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={webLightTheme}>{ui}</FluentProvider>)
const doc = { id: 1, fileName: 'contract.pdf', sizeBytes: 2048, createdAtUtc: '2026-11-02T10:00:00Z', adminOnly: false } as unknown as ContractDocument
const link = { id: 2, name: 'Hotel site', url: 'https://example.com', adminOnly: false } as unknown as ContractLink

describe('contract tabs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.assign(auth, { isAdmin: true, canEdit: true })
  })
  afterEach(() => cleanup())

  it('Documents lists saved and pending files, hides removed ones, and reports removals', async () => {
    const user = userEvent.setup()
    const onRemovePending = vi.fn()
    const onRemoveExisting = vi.fn()
    const pending = { key: 'k1', file: new File(['x'], 'new.pdf'), adminOnly: false }
    wrap(<ContractDocumentsTab contractId={5} documents={[doc, { ...doc, id: 9, fileName: 'gone.pdf' }]} pendingUploads={[pending]} removedDocumentIds={new Set([9])}
      onAddUpload={vi.fn()} onRemovePending={onRemovePending} onRemoveExisting={onRemoveExisting} />)

    expect(screen.getByText('contract.pdf')).toBeInTheDocument()
    expect(screen.getByText('new.pdf')).toBeInTheDocument()
    expect(screen.queryByText('gone.pdf')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Remove new.pdf' }))
    expect(onRemovePending).toHaveBeenCalledWith('k1')
    await user.click(screen.getByRole('button', { name: 'Delete contract.pdf' }))
    expect(onRemoveExisting).toHaveBeenCalledWith(1)
  })

  it('Documents downloads a saved file by its name', async () => {
    const user = userEvent.setup()
    wrap(<ContractDocumentsTab contractId={5} documents={[doc]} pendingUploads={[]} removedDocumentIds={new Set()} onAddUpload={vi.fn()} onRemovePending={vi.fn()} onRemoveExisting={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'contract.pdf' }))
    expect(download.mutate).toHaveBeenCalledWith({ contractId: 5, documentId: 1, fileName: 'contract.pdf' })
  })

  it('Documents shows an empty message, and only admins get the admin-only checkbox', () => {
    auth.isAdmin = false
    wrap(<ContractDocumentsTab contractId={5} documents={[]} pendingUploads={[]} removedDocumentIds={new Set()} onAddUpload={vi.fn()} onRemovePending={vi.fn()} onRemoveExisting={vi.fn()} />)
    expect(screen.getByText('No documents uploaded yet.')).toBeInTheDocument()
    expect(screen.queryByText(/Admin only \(only Admins/)).toBeNull()
  })

  it('Links adds a trimmed link (admin-only only for admins) and clears the form', async () => {
    const user = userEvent.setup()
    const onAdd = vi.fn()
    wrap(<ContractLinksTab links={[]} pendingLinks={[]} removedLinkIds={new Set()} onAdd={onAdd} onRemovePending={vi.fn()} onRemoveExisting={vi.fn()} />)

    const add = screen.getByRole('button', { name: 'Add Link' })
    expect(add).toBeDisabled()
    await user.type(screen.getByLabelText('Name'), '  Rates  ')
    await user.type(screen.getByLabelText('URL'), ' https://rates.example ')
    await user.click(screen.getByRole('checkbox', { name: 'Admin only' }))
    await user.click(add)

    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ name: 'Rates', url: 'https://rates.example', adminOnly: true }))
    expect(screen.getByLabelText('Name')).toHaveValue('')
    expect(add).toBeDisabled()
  })

  it('Links lists saved links, hides removed ones and reports removals', async () => {
    const user = userEvent.setup()
    const onRemoveExisting = vi.fn()
    wrap(<ContractLinksTab links={[link, { ...link, id: 3, name: 'Old' }]} pendingLinks={[]} removedLinkIds={new Set([3])} onAdd={vi.fn()} onRemovePending={vi.fn()} onRemoveExisting={onRemoveExisting} />)

    expect(screen.getByText('Hotel site')).toBeInTheDocument()
    expect(screen.queryByText('Old')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Delete Hotel site' }))
    expect(onRemoveExisting).toHaveBeenCalledWith(2)
  })
})
