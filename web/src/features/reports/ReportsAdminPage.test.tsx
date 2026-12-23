import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  isAdmin: true,
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  reorder: vi.fn(),
  rows: [
    { id: 1, displayName: 'Accrual', embedUrl: 'https://example.com/a', icon: 'Money', adminOnly: false, showOnHome: true, showInNav: true, sortOrder: 1 },
    { id: 2, displayName: 'Cumulative', embedUrl: 'https://example.com/b', icon: 'DataBar', adminOnly: true, showOnHome: false, showInNav: true, sortOrder: 2 },
    { id: 3, displayName: 'Summary', embedUrl: 'https://example.com/c', icon: 'Globe', adminOnly: false, showOnHome: true, showInNav: false, sortOrder: 3 },
  ],
}))

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: mocks.isAdmin, canEdit: true }) }))
vi.mock('./reports.api', () => ({
  useReports: () => ({ data: mocks.rows, isLoading: false, isError: false }),
  useCreateReport: () => ({ mutate: mocks.create, isPending: false, isError: false, error: null }),
  useUpdateReport: () => ({ mutate: mocks.update, isPending: false, isError: false, error: null }),
  useDeleteReport: () => ({ mutate: mocks.remove, isPending: false, isError: false, error: null }),
  useReorderReports: () => ({ mutate: mocks.reorder, isPending: false, isError: false, error: null }),
}))

import { ReportsAdminPage } from './ReportsAdminPage'

const ORIGINAL_ROWS = [...mocks.rows]

beforeEach(() => {
  mocks.rows = [...ORIGINAL_ROWS]
  mocks.isAdmin = true
  for (const fn of [mocks.create, mocks.update, mocks.remove, mocks.reorder]) fn.mockReset()
})
afterEach(cleanup)

const renderPage = () =>
  render(
    <MemoryRouter>
      <FluentProvider theme={webLightTheme}>
        <ReportsAdminPage />
      </FluentProvider>
    </MemoryRouter>,
  )

const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement

describe('ReportsAdminPage', () => {
  it('is admin only', () => {
    mocks.isAdmin = false
    renderPage()
    expect(screen.getByText(/Only administrators/)).toBeInTheDocument()
  })

  it('lists the reports with their order and visibility flags', () => {
    renderPage()
    expect(screen.getByText('Accrual')).toBeInTheDocument()
    expect(within(rowOf('Cumulative')).getAllByText(/^(Yes|No)$/).map((e) => e.textContent)).toEqual(['Yes', 'No', 'Yes'])
  })

  it('creates a report from pasted iframe code, with the chosen icon and visibility', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Report' }))
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(within(dialog).getByRole('button', { name: 'Create', hidden: true })).toBeDisabled()

    await user.type(within(dialog).getByRole('textbox', { name: /Display name/, hidden: true }), 'Occupancy')
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Power BI embed URL or code/, hidden: true }), { target: { value: '<iframe src="https://example.com/x"></iframe>' } })
    await user.click(within(dialog).getByRole('combobox', { name: /Tile icon/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: 'Calendar', hidden: true }))
    await user.click(within(dialog).getByRole('checkbox', { name: 'Show on the Home page', hidden: true }))
    await user.click(within(dialog).getByRole('checkbox', { name: /Admin only/, hidden: true }))
    await user.click(within(dialog).getByRole('button', { name: 'Create', hidden: true }))

    expect(mocks.create).toHaveBeenCalledWith(
      { displayName: 'Occupancy', embedUrl: '<iframe src="https://example.com/x"></iframe>', icon: 'Calendar', adminOnly: true, showOnHome: false, showInNav: true, builtInReport: null, showPowerBiButton: true },
      expect.anything(),
    )
  })

  it('edits a report, keeping its stored icon', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Edit Accrual' }))
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.click(within(dialog).getByRole('checkbox', { name: 'Show in the Reports menu', hidden: true }))
    await user.click(within(dialog).getByRole('button', { name: 'Save', hidden: true }))

    expect(mocks.update).toHaveBeenCalledWith(
      { id: 1, dto: { displayName: 'Accrual', embedUrl: 'https://example.com/a', icon: 'Money', adminOnly: false, showOnHome: true, showInNav: false, builtInReport: null, showPowerBiButton: true } },
      expect.anything(),
    )
  })

  it('creates a built-in report without a Power BI embed, and offers the Power BI button only once an embed is given', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'New Report' }))
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.type(within(dialog).getByRole('textbox', { name: /Display name/, hidden: true }), 'Accrual (live)')
    expect(within(dialog).getByRole('button', { name: 'Create', hidden: true })).toBeDisabled()
    expect(within(dialog).queryByRole('checkbox', { name: /Power BI button/, hidden: true })).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('combobox', { name: /Report type/, hidden: true }))
    await user.click(await screen.findByRole('option', { name: 'Accrual Report (built-in screen)', hidden: true }))
    expect(within(dialog).getByRole('button', { name: 'Create', hidden: true })).toBeEnabled()
    expect(within(dialog).getByRole('checkbox', { name: /Power BI button/, hidden: true })).toBeDisabled()

    fireEvent.change(within(dialog).getByRole('textbox', { name: /Power BI embed URL or code/, hidden: true }), { target: { value: 'https://example.com/x' } })
    const button = within(dialog).getByRole('checkbox', { name: /Power BI button/, hidden: true })
    expect(button).toBeEnabled()
    await user.click(button)
    await user.click(within(dialog).getByRole('button', { name: 'Create', hidden: true }))

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Accrual (live)', embedUrl: 'https://example.com/x', builtInReport: 'Accrual', showPowerBiButton: false }),
      expect.anything(),
    )
  })

  it('shows the report type of each row', () => {
    mocks.rows = [...mocks.rows, { id: 9, displayName: 'Live accrual', embedUrl: '', icon: 'Money', adminOnly: false, showOnHome: true, showInNav: true, sortOrder: 4, builtInReport: 'Accrual', showPowerBiButton: true } as (typeof mocks.rows)[number]]
    renderPage()
    expect(screen.getByText('Accrual Report (built-in screen)')).toBeInTheDocument()
    expect(screen.getAllByText('Power BI embed').length).toBe(3)
  })

  it('asks before deleting a report', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Delete Summary' }))
    expect(mocks.remove).not.toHaveBeenCalled()
    await user.click(within(await screen.findByRole('dialog', { hidden: true })).getByRole('button', { name: 'Delete' }))

    expect(mocks.remove).toHaveBeenCalledWith(3, expect.anything())
  })

  it('saves the new order when a row is dragged onto another', () => {
    renderPage()
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' }
    fireEvent.dragStart(rowOf('Accrual'), { dataTransfer })
    fireEvent.dragOver(rowOf('Summary'), { dataTransfer })
    fireEvent.drop(rowOf('Summary'), { dataTransfer })

    expect(mocks.reorder).toHaveBeenCalledWith([2, 3, 1])
  })

  it('does nothing when a row is dropped on itself', () => {
    renderPage()
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' }
    fireEvent.dragStart(rowOf('Accrual'), { dataTransfer })
    fireEvent.drop(rowOf('Accrual'), { dataTransfer })

    expect(mocks.reorder).not.toHaveBeenCalled()
  })
})
