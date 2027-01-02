import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ContractTemplate, SigningTemplateField } from '../../api/types'

const { state } = vi.hoisted(() => ({
  state: {
    saved: [] as unknown[],
    templates: {} as Record<string, unknown>,
    fields: {} as Record<string, unknown>,
    save: vi.fn(),
    remove: vi.fn(),
  },
}))

vi.mock('./contractTemplates.api', () => {
  const query = (over: object) => ({ data: undefined, isLoading: false, isError: false, error: null, ...over })
  const mutation = (mutate: unknown) => ({ mutate, reset: vi.fn(), isPending: false, isError: false, error: null })
  return {
    useContractTemplates: () => query({ data: state.saved }),
    useSigningTemplates: () => query(state.templates),
    useSigningTemplateFields: (_provider: string, id: string) => query(id ? state.fields : {}),
    useSigningValues: () => query({ data: [
      { name: 'Hotel.Name', label: 'Hotel name', group: 'Hotel' },
      { name: 'Hotel.ContactPhone', label: 'Contact phone', group: 'Hotel' },
      { name: 'Contract.StartDate', label: 'Start date', group: 'Contract' },
    ] }),
    useSaveContractTemplate: () => mutation(state.save),
    useDeleteContractTemplate: () => mutation(state.remove),
  }
})

import { ContractTemplatesSection } from './ContractTemplatesSection'

const field = (name: string, over: Partial<SigningTemplateField> = {}): SigningTemplateField =>
  ({ name, type: 'text', role: null, fillable: true, hasDefault: false, options: null, appValue: null, ...over })

const SAVED: ContractTemplate = {
  id: 9, provider: 'PandaDoc', templateId: 't1', templateName: 't1', description: 'Whole stay', usedFor: 'Cancellation',
  fieldMappings: [{ field: 'Lodging', value: 'Hotel.Name' }, { field: 'Gone', value: 'Hotel.Name' }],
}

const renderSection = () => {
  render(<FluentProvider theme={webLightTheme}><ContractTemplatesSection provider="PandaDoc" /></FluentProvider>)
  return userEvent.setup()
}

describe('ContractTemplatesSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.saved = [SAVED]
    state.templates = { data: [{ id: 't1', name: 'Cancel form' }, { id: 't2', name: 'Standard' }] }
    state.fields = { data: [field('Lodging'), field('Start Date', { appValue: 'Contract.StartDate' }), field('Sign', { type: 'signature', role: 'Hotel', fillable: false })] }
  })
  afterEach(() => cleanup())

  it('adds a template chosen from the signing tool, with its use and the mapped fields only', async () => {
    const user = renderSection()
    await user.click(screen.getByRole('button', { name: 'Add template' }))
    expect(screen.getByRole('button', { name: 'Save template' })).toBeDisabled()

    await user.click(screen.getByRole('combobox', { name: /^Template/ }))
    await user.click(screen.getByRole('option', { name: 'Standard' }))
    await user.click(screen.getByRole('combobox', { name: /^Used for/ }))
    await user.click(screen.getByRole('option', { name: 'New contract' }))
    await user.type(screen.getByRole('textbox', { name: 'Description' }), ' For most stays ')
    await user.click(screen.getByRole('combobox', { name: 'System field for Lodging' }))
    await user.click(within(screen.getByRole('group', { name: 'Hotel' })).getByRole('option', { name: 'Contact phone' }))
    await user.click(screen.getByRole('button', { name: 'Save template' }))

    expect(state.save).toHaveBeenCalledWith({ id: undefined, template: {
      provider: 'PandaDoc', templateId: 't2', templateName: 'Standard', description: 'For most stays', usedFor: 'New',
      fieldMappings: [{ field: 'Lodging', value: 'Hotel.ContactPhone' }],
    } }, expect.anything())
  })

  it('shows what fills each field, and only offers the ones the app can fill', async () => {
    const user = renderSection()
    await user.click(screen.getByRole('button', { name: 'Edit template t1' }))

    expect(screen.getByRole('combobox', { name: 'System field for Lodging' })).toHaveValue('Hotel: Hotel name')
    expect(screen.getByRole('combobox', { name: 'System field for Start Date' })).toHaveValue('Automatic (Contract: Start date)')
    expect(screen.queryByRole('combobox', { name: 'System field for Sign' })).not.toBeInTheDocument()
  })

  it('goes back to the automatic match, takes the tool\'s own name, and drops fields the template no longer has', async () => {
    const user = renderSection()
    await user.click(screen.getByRole('button', { name: 'Edit template t1' }))
    expect(screen.getByText(/Saving removes the mapping of fields this template does not have: Gone/)).toBeInTheDocument()

    await user.click(screen.getByRole('combobox', { name: 'System field for Lodging' }))
    await user.click(screen.getByRole('option', { name: 'Not filled' }))
    await user.click(screen.getByRole('button', { name: 'Save template' }))

    expect(state.save).toHaveBeenCalledWith({ id: 9, template: expect.objectContaining({ templateName: 'Cancel form', fieldMappings: [] }) }, expect.anything())
  })

  it('keeps the saved mapping when the template\'s fields cannot be read', async () => {
    state.templates = { isError: true, error: new Error('down') }
    state.fields = { isError: true, error: new Error('down') }
    const user = renderSection()
    await user.click(screen.getByRole('button', { name: 'Edit template t1' }))
    expect(screen.getByText(/templates could not be read from PandaDoc/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save template' }))

    expect(state.save).toHaveBeenCalledWith({ id: 9, template: expect.objectContaining({ templateId: 't1', fieldMappings: SAVED.fieldMappings }) }, expect.anything())
  })

  it.each([['start', ['Start date']], ['phone', ['Contact phone']], ['hotel', ['Hotel name', 'Contact phone']]])('finds system fields by typing a name or a group (%s)', async (text, found) => {
    const user = renderSection()
    await user.click(screen.getByRole('button', { name: 'Edit template t1' }))
    const box = screen.getByRole('combobox', { name: 'System field for Lodging' })

    await user.click(box)
    await user.clear(box)
    await user.keyboard(text)

    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(found)
    await user.keyboard('{Escape}')
    expect(box).toHaveValue('Hotel: Hotel name') // searching alone changes nothing
  })

  it('asks before deleting', async () => {
    const user = renderSection()
    await user.click(screen.getByRole('button', { name: 'Delete template t1' }))
    expect(state.remove).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete template' }))

    expect(state.remove).toHaveBeenCalledWith(9, expect.anything())
  })
})
