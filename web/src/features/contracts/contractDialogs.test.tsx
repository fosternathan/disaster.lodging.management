import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Contract, ContractAmendment, LodgingRequest } from '../../api/types'

const { updateAmendment, previewAmendment, previewRequestId, signingTemplates } = vi.hoisted(() => ({
  signingTemplates: { data: undefined as unknown, isLoading: false, isError: false, error: null as unknown },
  updateAmendment: { mutate: vi.fn(), isPending: false, isError: false, error: null as unknown },
  previewAmendment: { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null as unknown },
  previewRequestId: { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null as unknown },
}))

vi.mock('./contracts.api', () => ({
  useContractSigningTemplates: () => signingTemplates,
  useUpdateContractAmendment: () => updateAmendment,
  usePreviewContractAmendment: () => previewAmendment,
  usePreviewAmendmentRequestId: () => previewRequestId,
}))

import { AmendContractDialog } from './AmendContractDialog'
import { EditAmendmentDialog } from './EditAmendmentDialog'
import { GenerateSigningDocumentDialog, RemoveSigningDocumentDialog } from './SigningDocumentDialogs'

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={webLightTheme}>{ui}</FluentProvider>)

const contract = {
  id: 5, contractId: 42, version: 1, disasterResponseId: 7, startDate: '2026-11-01', endDate: '2026-11-06',
  adaRoomCount: 1, singleRoomCount: 4, doubleRoomCount: 2, conferenceRoomCount: 0,
} as unknown as Contract
const lodgingRequests = [
  { id: 11, requestId: '789-26E-Smith-01', disasterResponseId: 7, actionType: 'Extension', requestDate: '2026-11-09' },
] as unknown as LodgingRequest[]

describe('contract dialogs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateAmendment.isError = false
  })
  afterEach(() => cleanup())

  const template = (id: number, templateName: string, usedFor: string) => ({ id, provider: 'PandaDoc', templateId: `t${id}`, templateName, usedFor, description: null, fieldMappings: [] })
  const withTemplates = (suggestedId: number | null, templates = [template(1, 'Standard', 'New'), template(2, 'Cancel form', 'Cancellation')]) => {
    signingTemplates.data = { provider: 'PandaDoc', usedFor: 'Cancellation', suggestedId, templates }
  }
  const renderGenerate = (onGenerate = vi.fn()) => {
    wrap(<GenerateSigningDocumentDialog target={{ id: 5, label: '42-1' }} isPending={false} onClose={vi.fn()} onGenerate={onGenerate} />)
    return { user: userEvent.setup(), onGenerate }
  }

  it('GenerateSigningDocumentDialog starts on the template that fits and lets another be chosen', async () => {
    withTemplates(2)
    const { user, onGenerate } = renderGenerate()
    expect(screen.getByRole('combobox', { name: /Template/ })).toHaveValue('Cancel form (Cancellation)')

    await user.click(screen.getByRole('combobox', { name: /Template/ }))
    await user.click(screen.getByRole('option', { name: 'Standard (New contract)' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))

    expect(onGenerate).toHaveBeenCalledWith(undefined, 1)
  })

  it('GenerateSigningDocumentDialog waits for a choice when several templates fit, and says when none are set up', () => {
    withTemplates(null)
    renderGenerate()
    expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled()
    cleanup()

    withTemplates(null, [])
    renderGenerate()
    expect(screen.getByText(/No PandaDoc templates are set up/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate' })).toBeDisabled()
  })

  it('GenerateSigningDocumentDialog sends trimmed notes, or undefined when empty', async () => {
    withTemplates(1)
    const user = userEvent.setup()
    const onGenerate = vi.fn()
    wrap(<GenerateSigningDocumentDialog target={{ id: 5, label: '42-1' }} isPending={false} onClose={vi.fn()} onGenerate={onGenerate} />)

    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(onGenerate).toHaveBeenLastCalledWith(undefined, 1)

    await user.type(screen.getByRole('textbox', { name: 'Additional notes' }), '  late arrival  ')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(onGenerate).toHaveBeenLastCalledWith('late arrival', 1)
  })

  it('RemoveSigningDocumentDialog confirms, and disables the button while pending', async () => {
    const user = userEvent.setup()
    const onRemove = vi.fn()
    const { rerender } = wrap(<RemoveSigningDocumentDialog target={{ id: 5, label: '42-1' }} isPending={false} onClose={vi.fn()} onRemove={onRemove} />)
    await user.click(screen.getByRole('button', { name: 'Remove document' }))
    expect(onRemove).toHaveBeenCalledTimes(1)

    rerender(<FluentProvider theme={webLightTheme}><RemoveSigningDocumentDialog target={{ id: 5, label: '42-1' }} isPending onClose={vi.fn()} onRemove={onRemove} /></FluentProvider>)
    expect(screen.getByRole('button', { name: 'Remove document' })).toBeDisabled()
  })

  it('signing dialogs render nothing while there is no target', () => {
    wrap(<><GenerateSigningDocumentDialog target={null} isPending={false} onClose={vi.fn()} onGenerate={vi.fn()} /><RemoveSigningDocumentDialog target={null} isPending={false} onClose={vi.fn()} onRemove={vi.fn()} /></>)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('EditAmendmentDialog starts from the amendment and saves the edited values', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const amendment = { id: 9, amendmentId: 'A1', changeDescription: 'Extend', startDate: '2026-11-06', endDate: '2026-11-09' } as unknown as ContractAmendment
    wrap(<EditAmendmentDialog editing={{ contractId: 5, amendment }} onClose={onClose} />)

    const description = screen.getByRole('textbox', { name: /change description/i })
    expect(description).toHaveValue('Extend')
    await user.clear(description)
    await user.type(description, 'Extend again')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(updateAmendment.mutate).toHaveBeenCalledWith(
      { contractId: 5, amendmentId: 9, changeDescription: 'Extend again', startDate: '2026-11-06', endDate: '2026-11-09' },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
    updateAmendment.mutate.mock.calls[0][1].onSuccess()
    expect(onClose).toHaveBeenCalled()
  })

  it('EditAmendmentDialog will not save without a description', () => {
    const amendment = { id: 9, changeDescription: '', startDate: '2026-11-06', endDate: '2026-11-09' } as unknown as ContractAmendment
    wrap(<EditAmendmentDialog editing={{ contractId: 5, amendment }} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('AmendContractDialog asks for a request of the chosen type and keeps the amend button off until one is picked', async () => {
    const user = userEvent.setup()
    wrap(<AmendContractDialog contract={contract} lodgingRequests={lodgingRequests} onClose={vi.fn()} onBeforePreview={vi.fn()} onPreviewed={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Cancellation' }))
    expect(screen.getByText(/No existing Cancellation requests/)).toBeInTheDocument()

    // An Extension request exists, so the warning goes away, but nothing is picked yet.
    await user.click(screen.getByRole('button', { name: 'Extension' }))
    expect(screen.queryByText(/No existing/)).toBeNull()
    const actionButton = screen.getAllByRole('button', { name: 'Extension' }).at(-1)!
    expect(actionButton).toBeDisabled()
  })

  it('AmendContractDialog shows the contract being amended and the date rule for an extension', () => {
    wrap(<AmendContractDialog contract={contract} lodgingRequests={lodgingRequests} onClose={vi.fn()} onBeforePreview={vi.fn()} onPreviewed={vi.fn()} />)
    expect(screen.getByText('42-1')).toBeInTheDocument()
    expect(screen.getByText('End date is required to extend a contract.')).toBeInTheDocument()
  })

  it('AmendContractDialog sets the dates for the chosen operation', async () => {
    const user = userEvent.setup()
    wrap(<AmendContractDialog contract={contract} lodgingRequests={lodgingRequests} onClose={vi.fn()} onBeforePreview={vi.fn()} onPreviewed={vi.fn()} />)

    // Extension runs from the current end date; the end date waits for a request.
    expect(screen.getByLabelText(/Start Date of Contract/)).toHaveValue('2026-11-06')
    expect(screen.getByLabelText(/End Date of Contract/)).toHaveValue('')

    // Cancellation ends on the current end date; the start waits for a request.
    await user.click(screen.getByRole('button', { name: 'Cancellation' }))
    expect(screen.getByLabelText(/Start Date of Contract/)).toHaveValue('')
    expect(screen.getByLabelText(/End Date of Contract/)).toHaveValue('2026-11-06')
  })
})
