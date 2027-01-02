import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ role: 'Admin', get: vi.fn() }))
vi.mock('../../api/client', () => ({ apiClient: { get: mocks.get } }))
vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { displayName: 'Test', role: mocks.role }, isAdmin: mocks.role === 'Admin', canEdit: mocks.role !== 'Viewer' }),
}))

import { ActivityTab } from './ActivityTab'
import { ClientFormDialog, EMPTY_CLIENT_FORM } from '../clients/ClientFormDialog'
import { ContractFormDialog, EMPTY_CONTRACT_FORM } from '../contracts/ContractFormDialog'
import { DisasterResponseFormDialog, EMPTY_DISASTER_RESPONSE_FORM } from '../disaster-responses/DisasterResponseFormDialog'
import { EMPTY_HOTEL_FORM, HotelFormDialog } from '../hotels/HotelFormDialog'
import { LodgingRequestEditDialog } from '../lodging-requests/LodgingRequestEditDialog'

const entry = (id: number, changeType: string, changedAtUtc: string) => ({
  id, entityName: 'Hotel', entityId: 3, fieldName: `Field${id}`, oldValue: `old${id}`, newValue: `new${id}`, changeType, changedBy: 'Pat Lee', changedAtUtc,
})
const ENTRIES = [
  entry(1, 'Added', '2026-11-01T09:00:00Z'),
  entry(3, 'Deleted', '2026-11-03T09:00:00Z'),
  entry(2, 'Modified', '2026-11-02T09:00:00Z'),
]

let history: () => Promise<{ data: unknown }>
beforeEach(() => {
  mocks.role = 'Admin'
  history = async () => ({ data: ENTRIES })
  mocks.get.mockReset()
  mocks.get.mockImplementation((url: string) => (url.startsWith('/record-history/') ? history() : Promise.resolve({ data: [] })))
})
afterEach(cleanup)

function renderUi(ui: React.ReactElement) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FluentProvider theme={webLightTheme}><MemoryRouter>{ui}</MemoryRouter></FluentProvider>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

describe('ActivityTab', () => {
  it('lists the record\'s changes newest first, each with a pill for its change type', async () => {
    renderUi(<ActivityTab type="hotel" id={3} />)

    for (const type of ['Added', 'Modified', 'Deleted']) expect(await screen.findByText(type)).toHaveClass('fui-Badge')
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getByText(/^Field\d$/).textContent)).toEqual(['Field3', 'Field2', 'Field1'])
    expect(rows[0]).toHaveTextContent('old3')
    expect(rows[0]).toHaveTextContent('new3')
    expect(rows[0]).toHaveTextContent('Pat Lee')
  })

  it('says so when nothing is recorded, and when it cannot be loaded', async () => {
    history = async () => ({ data: [] })
    renderUi(<ActivityTab type="hotel" id={3} />)
    expect(await screen.findByText('No changes recorded yet.')).toBeInTheDocument()
    cleanup()

    history = () => Promise.reject(new Error('down'))
    renderUi(<ActivityTab type="hotel" id={3} />)
    expect(await screen.findByText("Couldn't load the activity.")).toBeInTheDocument()
  })
})

const common = { open: true, onOpenChange: vi.fn(), isSubmitting: false, onSubmit: vi.fn() }
const REQUEST = {
  id: 9, requestId: 'R-1', disasterResponseId: 1, clientId: null, requestorEmail: 'a@b.org', requestDate: '2026-11-01', actionType: 'New', status: 'New',
  numberOfPeople: 1, numberOfRooms: 1, lengthOfStayDays: 1, createdBy: 'a', createdAtUtc: '2026-11-01T00:00:00Z', modifiedBy: 'a', modifiedAtUtc: '2026-11-01T00:00:00Z',
} as never
const contract = (props: object = {}) => <ContractFormDialog {...common} mode="edit" initialValue={EMPTY_CONTRACT_FORM} contractId={5} {...props} />

describe('Activity tab on each detail dialog', () => {
  it.each([
    ['client/2', <ClientFormDialog {...common} mode="edit" initialValue={EMPTY_CLIENT_FORM} clientId={2} />],
    ['hotel/3', <HotelFormDialog {...common} mode="edit" initialValue={EMPTY_HOTEL_FORM} hotelId={3} />],
    ['lodging-request/9', <LodgingRequestEditDialog {...common} target={REQUEST} />],
    ['contract/5', contract()],
    ['disaster-response/7', <DisasterResponseFormDialog {...common} mode="edit" initialValue={EMPTY_DISASTER_RESPONSE_FORM} disasterResponseId={7} />],
  ])('asks only for %s, once the tab is opened', async (path, dialog) => {
    const user = renderUi(dialog)
    const asked = () => mocks.get.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/record-history/'))
    expect(asked()).toEqual([])

    await user.click(screen.getByRole('tab', { name: 'Activity' }))
    expect(await screen.findByText('Modified')).toHaveClass('fui-Badge')
    expect(asked()).toEqual([`/record-history/${path}`])
  })

  it.each([
    ['a new hotel', <HotelFormDialog {...common} mode="create" initialValue={EMPTY_HOTEL_FORM} />],
    ['a new client', <ClientFormDialog {...common} mode="create" initialValue={EMPTY_CLIENT_FORM} />],
    ['an unsaved lodging request', <LodgingRequestEditDialog {...common} target={REQUEST} isDraft />],
    ['an unsaved contract version', contract({ isAmendmentDraft: true })],
  ])('is not shown for %s', (_, dialog) => {
    renderUi(dialog)
    expect(screen.queryByRole('tab', { name: 'Activity' })).not.toBeInTheDocument()
  })

  it('is hidden on a contract for anyone who is not an Admin', () => {
    mocks.role = 'FullAccess'
    renderUi(contract())
    expect(screen.getByRole('tab', { name: 'Links' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Activity' })).not.toBeInTheDocument()
  })
})
