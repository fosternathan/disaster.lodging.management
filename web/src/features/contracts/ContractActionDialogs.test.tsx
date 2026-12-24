import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Contract } from '../../api/types'
import { DuplicateContractDialog, SignedDatesDialog } from './ContractActionDialogs'

const mocks = vi.hoisted(() => ({ sign: vi.fn(), duplicate: vi.fn() }))
vi.mock('./contracts.api', () => ({
  useSetSignedDates: () => ({ mutate: mocks.sign, isPending: false, isError: false }),
  useDuplicateContract: () => ({ mutate: mocks.duplicate, isPending: false, isError: false }),
}))

const contract = { id: 9, contractId: 5, version: 0, startDate: '2026-11-01', endDate: '2026-11-11' } as Contract
const show = (node: React.ReactNode) => render(<FluentProvider theme={webLightTheme}>{node}</FluentProvider>)

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('SignedDatesDialog', () => {
  it('saves only when both dates are entered', async () => {
    show(<SignedDatesDialog contract={{ ...contract, hotelSignedDate: '2026-01-02' }} onClose={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Red Cross signed on'), '2026-01-03')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(mocks.sign).toHaveBeenCalledWith({ id: 9, dates: { hotelSignedDate: '2026-01-02', redCrossSignedDate: '2026-01-03' } }, expect.anything())
  })

  it('offers Mark not signed only for a signed contract', async () => {
    show(<SignedDatesDialog contract={{ ...contract, hotelSignedDate: '2026-01-02', redCrossSignedDate: '2026-01-03' }} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mark not signed' }))
    expect(mocks.sign).toHaveBeenCalledWith({ id: 9, dates: null }, expect.anything())
  })
})

describe('DuplicateContractDialog', () => {
  it('sends the new start date and refuses one outside the contract', async () => {
    show(<DuplicateContractDialog contract={contract} onClose={vi.fn()} />)
    const input = screen.getByLabelText('New start date')
    await userEvent.clear(input)
    await userEvent.type(input, '2026-12-01')
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeDisabled()
    await userEvent.clear(input)
    await userEvent.type(input, '2026-11-05')
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }))
    expect(mocks.duplicate).toHaveBeenCalledWith({ id: 9, startDate: '2026-11-05' }, expect.anything())
  })
})
