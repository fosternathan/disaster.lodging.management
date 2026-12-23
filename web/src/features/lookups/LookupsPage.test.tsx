import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isAdmin: true,
  hide: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  rows: [
    { id: 1, category: 'PetType', code: 'Cat', name: 'Cat', sortOrder: 10, isActive: true },
    { id: 2, category: 'PetType', code: 'Dog', name: 'Dog', sortOrder: 20, isActive: false },
    { id: 3, category: 'PaymentMethod', code: 'DirectBill', name: 'Direct Bill', sortOrder: 10, isActive: true },
  ],
}))

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: mocks.isAdmin, canEdit: true }) }))
vi.mock('./lookups.api', () => ({
  useLookups: () => ({ data: mocks.rows, isLoading: false, isError: false }),
  useCreateLookup: () => ({ mutate: mocks.create, isPending: false, isError: false, error: null }),
  useUpdateLookup: () => ({ mutate: mocks.update, isPending: false, isError: false, error: null }),
  useHideLookup: () => ({ mutate: mocks.hide, isPending: false, isError: false, error: null }),
}))

import { LookupsPage } from './LookupsPage'

afterEach(cleanup)

const renderPage = () =>
  render(
    <MemoryRouter>
      <FluentProvider theme={webLightTheme}>
        <LookupsPage />
      </FluentProvider>
    </MemoryRouter>,
  )

describe('LookupsPage', () => {
  it('is admin only', () => {
    mocks.isAdmin = false
    renderPage()
    expect(screen.getByText(/Only administrators/)).toBeInTheDocument()
    mocks.isAdmin = true
  })

  it('lists active and hidden values', () => {
    renderPage()
    expect(screen.getByText('Direct Bill')).toBeInTheDocument()
    expect(screen.getByText('Hidden')).toBeInTheDocument()
  })

  it('hides (soft deletes) an active value and offers to restore a hidden one', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Hide Cat from new selections' }))
    expect(mocks.hide).toHaveBeenCalledWith(1)
    await user.click(screen.getByRole('button', { name: 'Restore Dog' }))
    expect(mocks.update).toHaveBeenCalledWith({ id: 2, dto: { category: 'PetType', name: 'Dog', sortOrder: 20, isActive: true } })
  })

  it('cannot delete a value the app depends on, but can still rename it', async () => {
    const user = userEvent.setup()
    mocks.rows.push({ id: 4, category: 'ReservationType', code: 'Staff', name: 'Staff', sortOrder: 30, isActive: true, isRequired: true } as (typeof mocks.rows)[number])
    mocks.hide.mockClear()
    renderPage()

    const remove = screen.getByRole('button', { name: 'Staff is used by the app and cannot be deleted' })
    await user.click(remove)
    expect(mocks.hide).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Edit Staff' }))
    expect(await screen.findByLabelText('Active (used by the app, cannot be hidden)')).toBeDisabled()
    await user.clear(screen.getByLabelText(/^Name/))
    await user.type(screen.getByLabelText(/^Name/), 'Staff')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(mocks.update).toHaveBeenCalledWith(
      { id: 4, dto: { category: 'ReservationType', name: 'Staff', sortOrder: 30, isActive: true } },
      expect.anything(),
    )
    mocks.rows.pop()
  })

  it('adds a new pet type', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Lookup Value' }))
    expect(await screen.findByText('New Pet Type', { selector: 'h2, [role=heading]' })).toBeInTheDocument()
    await user.type(await screen.findByLabelText(/^Name/), 'Bird')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(mocks.create).toHaveBeenCalledWith({ category: 'PetType', name: 'Bird', sortOrder: 100, isActive: true }, expect.anything())
  })

  it('adds a value to any lookup, not just pet types, with an optional code', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Lookup Value' }))
    await user.click(await screen.findByRole('combobox', { name: /^Lookup/ }))
    await user.click(await screen.findByRole('option', { name: 'Payment Method' }))
    expect(await screen.findByText('New Payment Method', { selector: 'h2, [role=heading]' })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/^Name/), 'Cheque')
    await user.type(screen.getByLabelText(/^Code/), 'CHQ')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(mocks.create).toHaveBeenCalledWith(
      { category: 'PaymentMethod', name: 'Cheque', sortOrder: 100, isActive: true, isCard: false, requiresDescription: false, code: 'CHQ' },
      expect.anything(),
    )
  })

  it('sets what a payment method asks for, and offers those options only to payment methods', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Lookup Value' }))
    expect(screen.queryByLabelText(/^Is a card/)).not.toBeInTheDocument()
    await user.click(await screen.findByRole('combobox', { name: /^Lookup/ }))
    await user.click(await screen.findByRole('option', { name: 'Payment Method' }))
    await user.type(screen.getByLabelText(/^Name/), 'P-Card')
    await user.click(await screen.findByLabelText(/^Is a card/))
    await user.click(screen.getByLabelText(/^Requires a description/))
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'P-Card', isCard: true, requiresDescription: true }), expect.anything())
  })
})
