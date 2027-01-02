import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Client, Contract, DisasterResponse, Hotel, LodgingRequest } from '../api/types'

// ---- Mocks: every feature API hook returns fixture data (queries) or a recording mutation. ----------

const { mocks, fakeModule } = vi.hoisted(() => {
  const mocks = {
    role: 'Admin' as 'Admin' | 'FullAccess' | 'Viewer',
    data: {} as Record<string, unknown[]>,
    homeFigures: undefined as unknown,
    mutations: {} as Record<string, { mutate: ReturnType<typeof vi.fn> }>,
  }
  const QUERY_HOOKS: Record<string, string> = {
    useClients: 'clients',
    useHotels: 'hotels',
    useContracts: 'contracts',
    useLodgingRequests: 'lodgingRequests',
    useDisasterResponses: 'disasterResponses',
    useAppSettings: 'appSettings',
    useAuditLogs: 'auditLogs',
    useTestDataActions: 'testDataActions',
    useReports: 'reports',
  }
  /** Replaces each `useX` export: known list hooks return fixtures, everything else is a recording mutation stub. */
  async function fakeModule(importOriginal: () => Promise<Record<string, unknown>>) {
    const original = await importOriginal()
    return Object.fromEntries(Object.entries(original).map(([name, value]) => {
      if (!name.startsWith('use')) return [name, value]
      if (name in QUERY_HOOKS) return [name, () => ({ data: mocks.data[QUERY_HOOKS[name]], isLoading: false, isError: false })]
      return [name, () => {
        mocks.mutations[name] ??= { mutate: vi.fn() }
        return { ...mocks.mutations[name], mutateAsync: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null, data: undefined }
      }]
    }))
  }
  return { mocks, fakeModule }
})

vi.mock('./clients/clients.api', (orig) => fakeModule(orig))
vi.mock('./hotels/hotels.api', (orig) => fakeModule(orig))
vi.mock('./contracts/contracts.api', (orig) => fakeModule(orig))
vi.mock('./lodging-requests/lodgingRequests.api', (orig) => fakeModule(orig))
vi.mock('./disaster-responses/disasterResponses.api', (orig) => fakeModule(orig))
vi.mock('./settings/settings.api', (orig) => fakeModule(orig))
vi.mock('./settings/contractTemplates.api', (orig) => fakeModule(orig))
vi.mock('./settings/testData.api', (orig) => fakeModule(orig))
vi.mock('./audit-logs/auditLogs.api', (orig) => fakeModule(orig))
vi.mock('./reports/reports.api', (orig) => fakeModule(orig))
vi.mock('./home/home.api', () => ({ useHomeFigures: () => ({ data: mocks.homeFigures }) }))
vi.mock('./welcome/welcome.api', () => ({ WELCOME_MESSAGE_KEY: 'welcomeMessage', useWelcomeMessage: () => ({ data: undefined }) }))
vi.mock('./lodging-requests/directory.api', () => ({ useRequestorDirectory: () => ({ data: [], isError: false, isLoading: false }) }))
vi.mock('../components/HotelsMap', () => ({ HotelsMap: () => null }))
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    user: { displayName: 'Test', role: mocks.role },
    isAdmin: mocks.role === 'Admin',
    canEdit: mocks.role !== 'Viewer',
    setRole: vi.fn(),
  }),
}))

import { ClientsListPage } from './clients/ClientsListPage'
import { HotelsListPage } from './hotels/HotelsListPage'
import { LodgingRequestsListPage } from './lodging-requests/LodgingRequestsListPage'
import { PageHeader } from '../components/PageHeader'
import { ContractFormDialog, EMPTY_CONTRACT_FORM } from './contracts/ContractFormDialog'
import { ContractsListPage } from './contracts/ContractsListPage'
import { HomePage } from './home/HomePage'
import { SettingsPage } from './settings/SettingsPage'
import { AuditLogsPage } from './audit-logs/AuditLogsPage'
import * as lookups from './lookups/lookups.api'

// ---- Fixtures --------------------------------------------------------------------------------------

const SETTINGS = [
  { id: 1, key: 'EmailFrom', value: 'ops@example.org', description: 'From address', modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
  { id: 2, key: 'DRResEmailTo', value: '', description: null, modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
  { id: 6, key: 'MailboxImportEnabled', value: 'false', description: 'Enabled', modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
  { id: 8, key: 'MailboxImportPollMinutes', value: '', description: 'Minutes', modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
  { id: 20, key: 'DocumentSigningProvider', value: 'PandaDoc', description: 'Provider', modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
  { id: 16, key: 'DocumentSigningRecipientRole', value: 'Front desk', description: 'Role', modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
  { id: 15, key: 'PandaDocApiKey', value: '********', isSecret: true, description: 'Key', modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
  ...['DocuSignEnvironment', 'DocuSignIntegrationKey', 'DocuSignUserId', 'DocuSignAccountId', 'DocuSignPrivateKey', 'DocuSignRecipientRole'].map((key, i) => (
    { id: 21 + i, key, value: '', isSecret: key === 'DocuSignPrivateKey', description: null, modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' }
  )),
]
const PANDADOC_KEYS = ['PandaDocApiKey', 'DocumentSigningRecipientRole']
const DOCUSIGN_KEYS = ['DocuSignEnvironment', 'DocuSignIntegrationKey', 'DocuSignUserId', 'DocuSignAccountId', 'DocuSignPrivateKey', 'DocuSignRecipientRole']
const LOGS = [
  { id: 1, entityName: 'Hotel', entityId: 5, fieldName: 'Name', oldValue: 'Old', newValue: 'New', changeType: 'Modified', changedBy: 'jane', changedAtUtc: '2026-11-08T10:00:00Z' },
]

const audit = { createdAtUtc: '', createdBy: '', modifiedAtUtc: '', modifiedBy: '' }
const DR = { id: 7, name: 'Winter Storm', drNumber: 789, fiscalYear: 2025, droNumber: '789-25', status: 'Open', featureFlags: [], ...audit } as unknown as DisasterResponse
const CLIENTS = [
  { id: 1, disasterResponseId: 7, firstName: 'Alex', lastName: 'Smith', status: 'CheckedIn', checkInDate: '2026-11-01', checkOutDate: null, numberOfPeople: 2, numberOfVehicles: 0, numberOfPets: 0, needsAdaRoom: false, lengthOfStayDays: 3, numberOfRooms: 1, ...audit },
  { id: 2, disasterResponseId: 7, firstName: 'Beth', lastName: 'Jones', status: 'New', checkInDate: null, checkOutDate: null, numberOfPeople: 1, numberOfVehicles: 0, numberOfPets: 0, needsAdaRoom: false, lengthOfStayDays: 1, numberOfRooms: 1, ...audit },
] as unknown as Client[]
const HOTELS = [
  { id: 3, name: 'Seaside Inn', city: 'Tampa', stateCode: 'FL', arePetsAllowed: true, defaultSingleRoomCount: 0, defaultDoubleRoomCount: 0, defaultAdaRoomCount: 0, defaultConferenceRoomCount: 0, ...audit },
] as unknown as Hotel[]
const REQUESTS = [
  { id: 4, requestId: '789-25C-Smith-01', disasterResponseId: 7, clientId: 1, clientDisplayName: 'Smith, Alex', requestorEmail: 'a@b.org', requestDate: '2026-11-01', actionType: 'New', status: 'New', numberSingleRoomsAssigned: 0, numberDoubleRoomsAssigned: 0, numberAdaRoomsAssigned: 0, numberOfPeople: 2, numberOfRooms: 1, needsAdaRoom: false, lengthOfStayDays: 3, staffRoomsNeeded: 0, staffAdaRoomsNeeded: 0, includeOnReservationReport: true, ...audit },
] as unknown as LodgingRequest[]
const STAFF_REQUESTS = [
  { id: 20, requestId: '789-25-0001', disasterResponseId: 7, clientId: null, contractId: 5, status: 'Completed', staffRoomsNeeded: 2, staffAdaRoomsNeeded: 1, ...audit },
  { id: 21, requestId: '789-25-0002', disasterResponseId: 7, clientId: null, contractId: 6, status: 'Completed', staffRoomsNeeded: 4, staffAdaRoomsNeeded: 1, ...audit },
] as unknown as LodgingRequest[]
const CONTRACTS = [
  { id: 5, contractId: 42, version: 0, disasterResponseId: 7, hotelId: 3, hotelName: 'Seaside Inn', lodgingRequestCount: 1, lodgingRequestIds: [4], staffRequestNumbers: ['789-0003', '789-0004'], availability: 'Active', reservationType: 'Client', startDate: '2026-11-01', endDate: '2026-11-05', singleRoomCount: 2, doubleRoomCount: 0, adaRoomCount: 0, conferenceRoomCount: 0, status: 'Draft', amendments: [], documents: [], links: [], ...audit },
  { id: 6, contractId: 43, version: 0, disasterResponseId: 7, hotelId: 3, hotelName: 'Seaside Inn', lodgingRequestCount: 0, lodgingRequestIds: [], availability: 'Inactive', reservationType: 'Client', startDate: '2026-12-01', endDate: '2026-12-05', singleRoomCount: 1, doubleRoomCount: 0, adaRoomCount: 0, conferenceRoomCount: 0, status: 'Draft', amendments: [], documents: [], links: [], ...audit },
] as unknown as Contract[]

const REPORTS = [
  { id: 11, displayName: 'Accrual Report', embedUrl: 'https://example.com/a', icon: 'Money', showOnHome: true, showInNav: true, sortOrder: 1 },
  { id: 12, displayName: 'Menu Only Report', embedUrl: 'https://example.com/b', icon: 'DataBar', showOnHome: false, showInNav: true, sortOrder: 2 },
]

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="location">{location.pathname} {JSON.stringify(location.state)}</span>
}

function renderPage(element: React.ReactElement, { path = '/page', state }: { path?: string; state?: unknown } = {}) {
  const user = userEvent.setup()
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={[{ pathname: path, state }]}>
        <Routes>
          <Route path={path} element={element} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </FluentProvider>,
  )
  return user
}

beforeEach(() => {
  mocks.homeFigures = { activeDisasterOperations: 1, activeContracts: 1, inactiveContracts: 1, activeStaffRooms: 3, inactiveStaffRooms: 5, newLodgingRequests: 1, housedClients: 1, hotels: 1 }
  mocks.role = 'Admin'
  mocks.data = { clients: CLIENTS, hotels: HOTELS, lodgingRequests: [...REQUESTS, ...STAFF_REQUESTS], contracts: CONTRACTS, disasterResponses: [DR], appSettings: SETTINGS, auditLogs: LOGS, reports: REPORTS }
  for (const key of Object.keys(mocks.mutations)) delete mocks.mutations[key]
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => cleanup())

// ---- Clients ---------------------------------------------------------------------------------------

describe('Clients screen', () => {
  it('lists clients in the shared grid', () => {
    renderPage(<ClientsListPage />)

    expect(screen.getByText('Clients')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Alex Smith' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Beth Jones' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeInTheDocument()
  })

  it('lets editors delete a client', async () => {
    mocks.role = 'FullAccess'
    const user = renderPage(<ClientsListPage />)

    await user.click(screen.getByRole('button', { name: 'Delete Beth Jones' }))

    expect(mocks.mutations.useDeleteClient.mutate).toHaveBeenCalledWith(2)
  })

  it('gives viewers read-only access', () => {
    mocks.role = 'Viewer'
    renderPage(<ClientsListPage />)

    expect(screen.getByRole('button', { name: 'View Alex Smith' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit Alex Smith' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Alex Smith' })).not.toBeInTheDocument()
  })

  it('opens the client for editing when arriving from a related link', () => {
    renderPage(<ClientsListPage />, { state: { editId: 1, fromLabel: 'Disaster Response Winter Storm', disasterResponseId: 7 } })

    expect(screen.getByRole('dialog')).toHaveTextContent('Edit Client')
    expect(screen.getByRole('button', { name: 'Disaster Response Winter Storm' })).toBeInTheDocument()
  })
})

// ---- Hotels ----------------------------------------------------------------------------------------

describe('Hotels screen', () => {
  it('lists hotels and lets editors delete', async () => {
    const user = renderPage(<HotelsListPage />)

    await user.click(screen.getByRole('button', { name: 'Delete Seaside Inn' }))

    expect(mocks.mutations.useDeleteHotel.mutate).toHaveBeenCalledWith(3)
  })

  const roomCells = () => within(screen.getAllByRole('row')[1]).getAllByRole('cell').slice(4, 7).map((c) => c.textContent)

  it('shows the rooms available at each hotel on open Disaster Responses', () => {
    mocks.data.contracts = CONTRACTS.map((c) => ({ ...c, endDate: '2099-12-31' }))
    renderPage(<HotelsListPage />)

    for (const type of ['Single', 'Double', 'ADA']) expect(screen.getByRole('columnheader', { name: new RegExp(`Available ${type} Rooms`) })).toBeInTheDocument()
    // Two contracts at the hotel, with 2 and 1 single rooms, and nothing assigned.
    expect(roomCells()).toEqual(['3', '0', '0'])
  })

  it('does not offer rooms from contracts that have ended', () => {
    mocks.data.contracts = CONTRACTS.map((c) => ({ ...c, endDate: '2020-01-01' }))
    renderPage(<HotelsListPage />)

    expect(roomCells()).toEqual(['0', '0', '0'])
  })

  it('does not offer rooms from a closed Disaster Response', () => {
    mocks.data.contracts = CONTRACTS.map((c) => ({ ...c, endDate: '2099-12-31' }))
    mocks.data.disasterResponses = [{ ...DR, status: 'Closed' }]
    renderPage(<HotelsListPage />)

    expect(roomCells()).toEqual(['0', '0', '0'])
  })

  it('gives viewers read-only access', () => {
    mocks.role = 'Viewer'
    renderPage(<HotelsListPage />)

    expect(screen.getByRole('button', { name: 'View Seaside Inn' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Seaside Inn' })).not.toBeInTheDocument()
  })
})

// ---- Lodging Requests ------------------------------------------------------------------------------

describe('Lodging Requests screen', () => {
  it('lists requests and lets editors delete', async () => {
    const user = renderPage(<LodgingRequestsListPage />)

    await user.click(screen.getByRole('button', { name: 'Delete 789-25C-Smith-01' }))

    expect(mocks.mutations.useDeleteLodgingRequest.mutate).toHaveBeenCalledWith(4)
  })

  it('cancels conference rooms on a staff request without a VCN', async () => {
    mocks.data.lodgingRequests = [{ ...REQUESTS[0], clientId: null, staffRoomsNeeded: 2, staffAdaRoomsNeeded: 0, staffConferenceRoomsNeeded: 2 }]
    const user = renderPage(<LodgingRequestsListPage />)
    await user.click(screen.getByRole('button', { name: 'Cancel / Extend' }))
    expect(screen.getByTestId('amend-summary')).toHaveTextContent('Staff conference needed: 2')

    const box = screen.getByRole('spinbutton', { name: 'Conference Rooms to Cancel', hidden: true })
    await user.type(box, '9')
    expect(box).toHaveValue(9)
    await user.click(screen.getByRole('button', { name: 'Submit', hidden: true }))

    expect(mocks.mutations.useCancellationOrExtensionPreview.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ existingLodgingRequestId: 4, conferenceRoomsToCancel: 9 }),
      expect.anything(),
    )
  })

  it('offers no conference rooms to cancel on a client request', async () => {
    const user = renderPage(<LodgingRequestsListPage />)

    await user.click(screen.getByRole('button', { name: 'Cancel / Extend' }))

    expect(screen.queryByRole('spinbutton', { name: 'Conference Rooms to Cancel', hidden: true })).not.toBeInTheDocument()
  })

  it('hides edit actions from viewers', () => {
    mocks.role = 'Viewer'
    renderPage(<LodgingRequestsListPage />)

    expect(screen.getByText('789-25C-Smith-01')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete 789-25C-Smith-01' })).not.toBeInTheDocument()
  })

  // The related screens are stood in for by their shared header, which owns the breadcrumb.
  it.each([
    { link: 'Go to contract', tab: /^Contracts/, path: '/contracts' },
    { link: 'Go to hotel', tab: /^Hotels/, path: '/hotels' },
    { link: 'Go to Client', tab: /^Supporting Info/, path: '/clients' },
  ])('returns from "$link" to the same request and tab via the breadcrumb, and stays closed once dismissed', async ({ link, tab, path }) => {
    const user = userEvent.setup()
    render(
      <FluentProvider theme={webLightTheme}>
        <MemoryRouter initialEntries={['/lodging-requests']}>
          <Routes>
            <Route path="/lodging-requests" element={<><LodgingRequestsListPage /><LocationProbe /></>} />
            <Route path={path} element={<PageHeader title="Related record" />} />
          </Routes>
        </MemoryRouter>
      </FluentProvider>,
    )
    // fireEvent: the grid can re-render its cells between user-event's pointer steps, losing the click on a loaded machine.
    fireEvent.click(screen.getByRole('button', { name: 'Edit 789-25C-Smith-01' }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('tab', { name: tab }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: link }))

    // hidden: the dialog that was just left can still have the page marked aria-hidden in jsdom.
    await user.click(await screen.findByRole('button', { name: 'Lodging Request 789-25C-Smith-01', hidden: true }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Lodging Request 789-25C-Smith-01')
    expect(within(dialog).getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true')

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('location')).not.toHaveTextContent('"editId"')
  })

  it('opens the request when arriving from a related link', () => {
    renderPage(<LodgingRequestsListPage />, { state: { editId: 4, fromLabel: 'Clients' } })

    expect(screen.getByRole('dialog')).toHaveTextContent('Lodging Request 789-25C-Smith-01')
  })

  it('uses the same General layout as the new request screen, plus the Contracts and Hotels tabs', () => {
    renderPage(<LodgingRequestsListPage />, { state: { editId: 4, fromLabel: 'Clients' } })
    const dialog = screen.getByRole('dialog')

    expect(within(dialog).getAllByRole('tab')).toHaveLength(5)
    for (const name of [/^General/, /^Client Info/, /^Supporting Info/, /^Contracts/, /^Hotels/]) expect(within(dialog).getByRole('tab', { name })).toBeInTheDocument()
    const idBox = within(dialog).getByRole('textbox', { name: /Request Id/ })
    expect(within(dialog).getByRole('radio', { name: 'Staff' }).compareDocumentPosition(idBox)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(within(dialog).getByRole('textbox', { name: /Requestor Email/ })).toHaveValue('a@b.org')
    expect(within(dialog).getByRole('link', { name: 'a@b.org' })).toHaveAttribute('href', 'mailto:a@b.org')
    expect(within(dialog).getByRole('textbox', { name: 'Room Request Notes' })).toBeInTheDocument()
  })

  it('shows the Client Info tab as plain data rather than disabled controls', async () => {
    const user = renderPage(<LodgingRequestsListPage />, { state: { editId: 4, fromLabel: 'Clients' } })
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('tab', { name: /^Client Info/ }))

    expect(within(dialog).getByText('Head of Household')).toBeInTheDocument()
    expect(within(dialog).queryByRole('textbox', { name: 'Head of Household' })).not.toBeInTheDocument()
    for (const name of ['RC Care Case Number', 'Nbr. Of People', 'Current Location']) expect(within(dialog).queryByRole('textbox', { name })).not.toBeInTheDocument()
  })

  it('keeps the Request Id editable when editing, with a reset back to the saved id', async () => {
    const user = renderPage(<LodgingRequestsListPage />, { state: { editId: 4, fromLabel: 'Clients' } })
    const dialog = screen.getByRole('dialog')
    const id = within(dialog).getByRole('textbox', { name: /Request Id/ }) as HTMLInputElement
    expect(id).toBeEnabled()
    expect(within(dialog).queryByRole('button', { name: 'Reset Id' })).not.toBeInTheDocument()

    await user.clear(id)
    await user.type(id, 'MY-ID')
    await user.click(within(dialog).getByRole('button', { name: 'Reset Id' }))
    expect(id.value).toBe('789-25C-Smith-01')

    await user.type(id, '-X')
    await user.click(within(dialog).getByRole('button', { name: 'Submit' }))

    expect(mocks.mutations.useUpdateLodgingRequest.mutate).toHaveBeenCalledWith(
      { id: 4, dto: expect.objectContaining({ requestId: '789-25C-Smith-01-X' }) },
      expect.anything(),
    )
  })

  it('shows the Hotel section for client requests with read-only assigned room counts that are never negative', () => {
    renderPage(<LodgingRequestsListPage />, { state: { editId: 4, fromLabel: 'Clients' } })
    const dialog = screen.getByRole('dialog')

    for (const label of ['ADA', 'Double', 'Single', 'Conference']) {
      const input = within(dialog).getByRole('textbox', { name: `${label} Rooms Assigned` }) as HTMLInputElement
      expect(input).toHaveAttribute('readonly')
      expect(Number(input.value)).toBeGreaterThanOrEqual(0)
    }
  })

  it('shows how many contracts and hotels are assigned on their tabs', () => {
    renderPage(<LodgingRequestsListPage />, { state: { editId: 4, fromLabel: 'Clients' } })
    const dialog = screen.getByRole('dialog')

    expect(within(dialog).getByRole('tab', { name: 'Contracts (1)' })).toBeInTheDocument()
    expect(within(dialog).getByRole('tab', { name: 'Hotels (1)' })).toBeInTheDocument()
  })

  it('lists the assigned contracts and hotels in grids with links to each record', async () => {
    const user = renderPage(<LodgingRequestsListPage />, { state: { editId: 4, fromLabel: 'Clients' } })
    const dialog = screen.getByRole('dialog')

    await user.click(within(dialog).getByRole('tab', { name: /^Contracts/ }))
    expect(within(dialog).getByRole('button', { name: 'Go to contract' })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('tab', { name: /^Hotels/ }))
    expect(within(dialog).getAllByText('Seaside Inn').length).toBeGreaterThan(0)
    expect(within(dialog).getByRole('button', { name: /Export CSV/ })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Go to hotel' }))

    expect(screen.getByTestId('location')).toHaveTextContent('/hotels')
    expect(screen.getByTestId('location')).toHaveTextContent('"editId":3')
  })
})

// ---- Contracts -------------------------------------------------------------------------------------

describe('Contracts screen', () => {
  it('lists contracts with their hotel and lets editors delete', async () => {
    const user = renderPage(<ContractsListPage />)

    expect(screen.getAllByText('Seaside Inn').length).toBeGreaterThan(0)
    await user.click(screen.getAllByRole('button', { name: /^Delete contract/ })[0])

    expect(mocks.mutations.useDeleteContract.mutate).toHaveBeenCalled()
  })

  it('asks for the current PandaDoc statuses when it opens, whoever is looking', () => {
    renderPage(<ContractsListPage />)
    expect(mocks.mutations.useRefreshSigningStatus.mutate).toHaveBeenCalledTimes(1)

    cleanup()
    mocks.role = 'Viewer'
    renderPage(<ContractsListPage />)
    expect(mocks.mutations.useRefreshSigningStatus.mutate).toHaveBeenCalledTimes(2)
  })

  it('shows each contract\'s PandaDoc status in its own column, and a dash when there is no document', () => {
    mocks.data.contracts = [{ ...CONTRACTS[0], envelopeId: 'doc-1', signingStatus: 'waiting_approval' }, CONTRACTS[1]]
    renderPage(<ContractsListPage />)

    expect(screen.getByRole('columnheader', { name: /Signing Status/ })).toBeInTheDocument()
    expect(screen.getByText('Waiting approval')).toBeInTheDocument()
    expect(screen.queryByText('Completed')).not.toBeInTheDocument()
  })

  it('shows a completed PandaDoc document as Completed', () => {
    mocks.data.contracts = [{ ...CONTRACTS[0], envelopeId: 'doc-1', signingStatus: 'completed' }, CONTRACTS[1]]
    renderPage(<ContractsListPage />)

    expect(screen.getByText('Completed')).toBeInTheDocument()
  })

  it('lets admins create the signing document for a Draft contract, and nobody else', async () => {
    const user = renderPage(<ContractsListPage />)

    const generateDialog = async () => (await screen.findByText(/Shown in the notes section of the document/)).closest('[role="dialog"]') as HTMLElement
    await user.click(screen.getAllByRole('button', { name: /^Generate contract 42-0/ })[0])
    expect(mocks.mutations.useCreateSigningDocument.mutate).not.toHaveBeenCalled() // the notes popup comes first
    await user.type(within(await generateDialog()).getByRole('textbox', { name: /Additional notes/, hidden: true }), 'Parking is limited')
    await user.click(within(await generateDialog()).getByRole('button', { name: 'Generate', hidden: true }))
    expect(mocks.mutations.useCreateSigningDocument.mutate).toHaveBeenCalledWith({ contractId: 5, notes: 'Parking is limited' }, expect.anything())

    cleanup()
    mocks.role = 'FullAccess'
    renderPage(<ContractsListPage />)
    expect(screen.queryByRole('button', { name: /^Generate contract/ })).not.toBeInTheDocument()
  })

  it('swaps Generate for a confirmed Remove once the contract has a signing document, for admins only', async () => {
    mocks.data.contracts = [{ ...CONTRACTS[0], envelopeId: 'doc-1' }, CONTRACTS[1]]
    const user = renderPage(<ContractsListPage />)

    expect(screen.queryByRole('button', { name: /^Generate contract 42-0/ })).not.toBeInTheDocument()
    const removeIcon = () => screen.getAllByRole('button', { name: /^Remove the signing document from contract 42-0/ })[0]
    await user.click(removeIcon())
    expect(mocks.mutations.useRemoveSigningDocument.mutate).not.toHaveBeenCalled() // asks first
    expect(await screen.findByText(/archives the draft for contract 42-0 in the signing tool/)).toBeInTheDocument()
    await user.click(within((await screen.findByText(/archives the draft for contract 42-0/)).closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Cancel', hidden: true }))
    await waitFor(() => expect(screen.queryByText(/archives the draft for contract 42-0/)).not.toBeInTheDocument())
    expect(mocks.mutations.useRemoveSigningDocument.mutate).not.toHaveBeenCalled()

    await user.click(removeIcon())
    await user.click(within((await screen.findByText(/archives the draft for contract 42-0/)).closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Remove document', hidden: true }))
    expect(mocks.mutations.useRemoveSigningDocument.mutate).toHaveBeenCalledWith(5, expect.anything())

    cleanup()
    mocks.role = 'FullAccess'
    renderPage(<ContractsListPage />)
    expect(screen.queryByRole('button', { name: /^Remove the signing document/ })).not.toBeInTheDocument()
  })

  it("shows each contract's staff VCN numbers in the VCN Number column, with a dash when it has none", () => {
    const vcnCellOf = (editLabel: RegExp) => {
      const headers = screen.getAllByRole('columnheader')
      const vcnIndex = headers.findIndex((h) => /VCN Number/.test(h.textContent ?? ''))
      expect(vcnIndex).toBeGreaterThan(-1)
      const row = screen.getAllByRole('button', { name: editLabel })[0].closest('tr') as HTMLElement
      return within(row).getAllByRole('cell')[vcnIndex]
    }

    renderPage(<ContractsListPage />)
    expect(vcnCellOf(/^Edit contract 42-0/)).toHaveTextContent('789-0003, 789-0004')   // both staff VCNs, comma-separated
    cleanup()

    renderPage(<ContractsListPage />, { state: { availability: 'Inactive', fromLabel: 'Home' } })
    expect(vcnCellOf(/^Edit contract 43-0/)).toHaveTextContent('—')                      // no staff requests
  })

  it('shows only Active contracts by default, and the other availabilities are one filter change away', async () => {
    const user = renderPage(<ContractsListPage />)

    expect(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0]).toBeInTheDocument()   // Active
    expect(screen.queryByRole('button', { name: /^Edit contract 43-0/ })).not.toBeInTheDocument()  // Inactive: hidden by default

    const availability = screen.getAllByRole('combobox').find((c) => (c as HTMLInputElement).value === 'Active')!
    await user.click(availability)
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Inactive', hidden: true }))

    expect(screen.getAllByRole('button', { name: /^Edit contract 43-0/ })[0]).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0]).toBeInTheDocument()
  })

  it('shows the VCN Number beside the Request Id when adding a Lodging Request, and finds requests by it', async () => {
    mocks.data.lodgingRequests = [
      { ...REQUESTS[0], id: 31, requestId: '789-25-0031', clientId: null, clientDisplayName: null, staffRequestNumber: 'VCN-31', contractId: null },
      { ...REQUESTS[0], id: 32, requestId: '789-25C-Jones-01', clientDisplayName: 'Jones, Beth', contractId: null },
    ]
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.click(within(dialog).getByRole('tab', { name: /Lodging Requests/, hidden: true }))
    await user.click(within(dialog).getByPlaceholderText(/^Add a Lodging Request/))

    const search = await screen.findByPlaceholderText(/VCN number/)
    const headers = screen.getAllByRole('columnheader', { hidden: true }).map((h) => h.textContent)
    expect(headers[headers.indexOf('VCN Number') - 1]).toBe('Request Id')
    const cellsOf = (id: string) => within(screen.getByText(id).closest('tr')!).getAllByRole('cell', { hidden: true }).map((c) => c.textContent)
    expect(cellsOf('789-25-0031')[1]).toBe('VCN-31')
    expect(cellsOf('789-25C-Jones-01')[1]).toBe('—')

    fireEvent.change(search, { target: { value: 'vcn-31' } })
    expect(screen.getByText('789-25-0031')).toBeInTheDocument()
    expect(screen.queryByText('789-25C-Jones-01')).not.toBeInTheDocument()
  })

  it('offers the Reservation Report from an existing contract and opens it', async () => {
    const user = renderPage(<ContractsListPage />)

    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const editDialog = screen.getByRole('dialog', { hidden: true })
    const reportButton = within(editDialog).getByRole('button', { name: 'Reservation Report', hidden: true })
    const cancelButton = within(editDialog).getByRole('button', { name: 'Cancel', hidden: true })
    // Left-aligned: it lives in its own footer group, apart from the Cancel/Save group on the right.
    expect(reportButton.parentElement).not.toBe(cancelButton.parentElement)
    expect(reportButton.parentElement!.compareDocumentPosition(cancelButton.parentElement!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.click(reportButton)

    const dialogs = screen.getAllByRole('dialog', { hidden: true })
    expect(dialogs.some((d) => d !== editDialog && d.textContent?.includes('Reservation Report') && within(d).queryByRole('button', { name: 'Download', hidden: true }))).toBe(true)
  })

  it('gives admins Generate Contract / Remove Contract beside the Reservation Report in the details, and nobody else', async () => {
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    const report = within(dialog).getByRole('button', { name: 'Reservation Report', hidden: true })
    const generate = within(dialog).getByRole('button', { name: 'Generate Contract', hidden: true })
    expect(generate.parentElement).toBe(report.parentElement) // same footer group
    expect(report.compareDocumentPosition(generate) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // to its right
    expect(within(dialog).queryByRole('button', { name: 'Remove Contract', hidden: true })).not.toBeInTheDocument()

    await user.click(generate)
    expect(await screen.findByText(/Shown in the notes section of the document/)).toBeInTheDocument() // the notes popup
    cleanup()

    mocks.data.contracts = [{ ...CONTRACTS[0], envelopeId: 'doc-1' }, CONTRACTS[1]]
    const again = renderPage(<ContractsListPage />)
    await again.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const withDoc = screen.getByRole('dialog', { hidden: true })
    expect(within(withDoc).queryByRole('button', { name: 'Generate Contract', hidden: true })).not.toBeInTheDocument()
    await again.click(within(withDoc).getByRole('button', { name: 'Remove Contract', hidden: true }))
    expect(await screen.findByText(/archives the draft for contract 42-0 in the signing tool/)).toBeInTheDocument() // confirmation first
    expect(mocks.mutations.useRemoveSigningDocument.mutate).not.toHaveBeenCalled()
    cleanup()

    mocks.role = 'FullAccess'
    const staff = renderPage(<ContractsListPage />)
    await staff.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const staffDialog = screen.getByRole('dialog', { hidden: true })
    expect(within(staffDialog).queryByRole('button', { name: /Generate Contract|Remove Contract/, hidden: true })).not.toBeInTheDocument()
  })

  it('lets you set a daily tax per room type and add as many additional taxes as needed, saved with the contract', async () => {
    mocks.data.contracts = [{ ...CONTRACTS[0], singleRoomRate: 100, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0, dailyParkingFee: 0, dailyPetFee: 0, oneTimePetFee: 0, arePetsAllowed: false, dailyTaxRate: 0.07, singleRoomDailyTax: null, additionalTaxes: [] }, CONTRACTS[1]]
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.click(within(dialog).getByRole('tab', { name: 'Rooms, Rates & Fees', hidden: true }))

    // Per room type: empty means the contract's rate applies; a value replaces it for that type.
    const single = within(dialog).getByRole('textbox', { name: 'Single daily tax', hidden: true })
    expect(single).toHaveValue('')
    await user.click(single)
    await user.type(single, '4')
    expect(within(dialog).getAllByText('$208.00').length).toBeGreaterThan(0) // 2 single rooms x ($100 rate + $4 own tax): the row total and the daily total
    expect(within(dialog).getByRole('textbox', { name: 'Double daily tax', hidden: true })).toHaveAttribute('placeholder', '$0.07') // the others show the contract rate

    // Additional taxes: pick a type from the lookup, give an amount, add another, remove one.
    await user.click(within(dialog).getByRole('button', { name: 'Add tax', hidden: true }))
    await user.click(within(dialog).getByRole('combobox', { name: 'Tax type 1', hidden: true }))
    await user.click(await screen.findByRole('option', { name: 'City', hidden: true }))
    expect(within(dialog).getAllByText('$208.00').length).toBeGreaterThan(0)   // an amount still at 0 adds nothing yet
    await user.click(within(dialog).getByRole('button', { name: 'Add tax', hidden: true }))
    await user.click(within(dialog).getByRole('button', { name: 'Remove tax 2', hidden: true }))
    expect(within(dialog).queryByRole('combobox', { name: 'Tax type 2', hidden: true })).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Save', hidden: true }))
    expect(mocks.mutations.useUpdateContract.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ id: 5, dto: expect.objectContaining({ singleRoomDailyTax: 4, doubleRoomDailyTax: null, additionalTaxes: [expect.objectContaining({ taxTypeId: 11, amount: 0 })] }) }),
      expect.anything(),
    )
  })

  it('will not save an additional tax that has no tax type chosen', async () => {
    mocks.data.contracts = [{ ...CONTRACTS[0], singleRoomRate: 100, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0, dailyParkingFee: 0, dailyPetFee: 0, oneTimePetFee: 0, arePetsAllowed: false, dailyTaxRate: 0, additionalTaxes: [] }, CONTRACTS[1]]
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.click(within(dialog).getByRole('tab', { name: 'Rooms, Rates & Fees', hidden: true }))
    await user.click(within(dialog).getByRole('button', { name: 'Add tax', hidden: true }))

    expect(within(dialog).getByRole('button', { name: 'Save', hidden: true })).toBeDisabled()
  })

  it('keeps the Rooms, Rates & Fees and Terms tabs disabled until a hotel is chosen, and saves the donated rooms and incidentals', async () => {
    const empty = renderPage(<ContractsListPage />)
    await empty.click(screen.getByRole('button', { name: 'New Contract' }))
    const newDialog = await screen.findByRole('dialog', { hidden: true })
    expect(within(newDialog).getByRole('tab', { name: 'Rooms, Rates & Fees', hidden: true })).toBeDisabled()
    expect(within(newDialog).getByRole('tab', { name: 'Terms', hidden: true })).toBeDisabled()
    cleanup()

    mocks.data.contracts = [{ ...CONTRACTS[0], singleRoomRate: 100, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0, dailyParkingFee: 0, dailyPetFee: 0, oneTimePetFee: 0, arePetsAllowed: false, dailyTaxRate: 0, additionalTaxes: [] }, CONTRACTS[1]]
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.click(within(dialog).getByRole('tab', { name: 'Terms', hidden: true }))
    const donated = within(dialog).getByRole('textbox', { name: 'Donated Rooms Count', hidden: true })
    await user.click(donated)
    await user.type(donated, '3')
    await user.click(within(dialog).getByRole('checkbox', { name: 'The organization is responsible for incidentals', hidden: true }))
    await user.click(within(dialog).getByRole('button', { name: 'Save', hidden: true }))

    expect(mocks.mutations.useUpdateContract.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ dto: expect.objectContaining({ donatedRoomsCount: 3, redCrossResponsibleForIncidentals: true }) }),
      expect.anything(),
    )
  }, 15000)

  it('saves the confirmation number and the PO # entered on the Terms tab', async () => {
    mocks.data.contracts = [{ ...CONTRACTS[0], paymentMethod: 'DirectBill', singleRoomRate: 100, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0, dailyParkingFee: 0, dailyPetFee: 0, oneTimePetFee: 0, arePetsAllowed: false, dailyTaxRate: 0, additionalTaxes: [] }, CONTRACTS[1]]
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.click(within(dialog).getByRole('tab', { name: 'Terms', hidden: true }))
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'PO # / Details', hidden: true }), { target: { value: 'PO-9' } })
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Confirmation Number', hidden: true }), { target: { value: 'CONF-1' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save', hidden: true }))

    expect(mocks.mutations.useUpdateContract.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ dto: expect.objectContaining({ directBillPoNumber: 'PO-9', confirmationNumber: 'CONF-1' }) }),
      expect.anything(),
    )
  }, 15000)

  it('asks for card details and a description when the payment method is set up for both', async () => {
    // A payment method as an admin could set it up on the Lookups page.
    const original = lookups.useLookupCategory
    const spy = vi.spyOn(lookups, 'useLookupCategory').mockImplementation((category, labels) => {
      const result = original(category, labels)
      const options = [{ id: 99, category, code: 'P-Card', name: 'P-Card', sortOrder: 1, isActive: true, isCard: true, requiresDescription: true }]
      return category === 'PaymentMethod' ? { ...result, options } : result
    })
    try {
      mocks.data.contracts = [{ ...CONTRACTS[0], paymentMethod: 'P-Card' }, CONTRACTS[1]]
      const user = renderPage(<ContractsListPage />)
      await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
      const dialog = screen.getByRole('dialog', { hidden: true })
      await user.click(within(dialog).getByRole('tab', { name: 'Terms', hidden: true }))
      expect(within(dialog).getByText('Card Last Four')).toBeInTheDocument()
      expect(within(dialog).getByText('Card Funded Amount')).toBeInTheDocument()
      expect(within(dialog).getByRole('textbox', { name: 'PO # / Details', hidden: true })).toBeInTheDocument()
    } finally {
      spy.mockRestore()
    }
  }, 15000)

  it('hides the PO # on a credit card contract but keeps the confirmation number', async () => {
    mocks.data.contracts = [{ ...CONTRACTS[0], paymentMethod: 'CreditCard', confirmationNumber: 'CONF-1' }, CONTRACTS[1]]
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.click(within(dialog).getByRole('tab', { name: 'Terms', hidden: true }))

    expect(within(dialog).queryByRole('textbox', { name: 'PO # / Details', hidden: true })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: 'Confirmation Number', hidden: true })).toHaveValue('CONF-1')
  }, 15000)

  it('has Reservation Type on the Terms tab, not Details, in a column apart from the billing fields', async () => {
    mocks.data.contracts = [{ ...CONTRACTS[0], paymentMethod: 'DirectBill' }, CONTRACTS[1]]
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(within(dialog).queryByText('Reservation Type')).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('tab', { name: 'Terms', hidden: true }))
    const column = (label: string) => within(dialog).getByText(label).closest('div[style*="flex"]')

    expect(column('Reservation Type')).toBe(column('Cancellation Policy'))
    expect(column('Payment Method')).toBe(column('PO # / Details'))
    expect(column('Payment Method')).not.toBe(column('Reservation Type'))
  }, 15000)

  it('shows a required-field error on a contract date as soon as it is cleared, and clears it when filled', async () => {
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    const start = within(dialog).getByLabelText(/^Start Date/) as HTMLInputElement

    fireEvent.change(start, { target: { value: '' } })
    expect(within(dialog).getByText('Enter a start date.')).toBeInTheDocument()

    fireEvent.change(start, { target: { value: '2026-11-01' } })
    expect(within(dialog).queryByText('Enter a start date.')).not.toBeInTheDocument()
  })

  it('queues a new link on the screen and writes nothing until the Contract is saved', async () => {
    // Rates must be set for the rooms the contract holds, or Save stays disabled.
    mocks.data.contracts = [{ ...CONTRACTS[0], singleRoomRate: 100, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0, dailyParkingFee: 0, dailyPetFee: 0, oneTimePetFee: 0, arePetsAllowed: false, dailyTaxRate: 0, additionalTaxes: [] }, CONTRACTS[1]]
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: /^Edit contract 42-0/ })[0])
    const dialog = screen.getByRole('dialog', { hidden: true })
    await user.click(within(dialog).getByRole('tab', { name: 'Links', hidden: true }))
    await user.type(within(dialog).getByRole('textbox', { name: 'Name', hidden: true }), 'Folder')
    await user.type(within(dialog).getByRole('textbox', { name: 'URL', hidden: true }), 'https://x.org')
    await user.click(within(dialog).getByRole('button', { name: 'Add Link', hidden: true }))

    expect(within(dialog).getByText(/Folder/)).toBeInTheDocument()
    expect(within(dialog).getByText(/Pending — saved when you click Save/)).toBeInTheDocument()
    expect(mocks.mutations.useCreateContractLink.mutate).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: 'Save', hidden: true }))
    expect(mocks.mutations.useUpdateContract.mutate).toHaveBeenCalledTimes(1)
  }, 15000)

  it('does not offer the Reservation Report on a new contract, but viewers can open it from the read-only view', async () => {
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getByRole('button', { name: 'New Contract' }))
    expect(within(await screen.findByRole('dialog', { hidden: true })).queryByRole('button', { name: 'Reservation Report', hidden: true })).not.toBeInTheDocument()
    cleanup()

    mocks.role = 'Viewer'
    const viewer = renderPage(<ContractsListPage />)
    await viewer.click(screen.getAllByRole('button', { name: /^View contract 42-0/ })[0])
    const viewDialog = await screen.findByRole('dialog', { hidden: true })
    await viewer.click(within(viewDialog).getByRole('button', { name: 'Reservation Report', hidden: true }))

    const download = await screen.findByRole('button', { name: 'Download', hidden: true })
    const report = download.closest('[role="dialog"]') as HTMLElement
    expect(report).not.toBe(viewDialog)
    expect(within(report).queryByRole('button', { name: 'Email', hidden: true })).not.toBeInTheDocument()
    expect(within(report).queryByRole('button', { name: 'Attach to Contract', hidden: true })).not.toBeInTheDocument()
  }, 15000)

  it('pre-filters by availability when arriving from a Home KPI tile', () => {
    renderPage(<ContractsListPage />, { state: { availability: 'Inactive', fromLabel: 'Home' } })

    const deletes = screen.getAllByRole('button', { name: /^Delete contract/ })
    expect(deletes).toHaveLength(1)
    expect(deletes[0]).toHaveAccessibleName(expect.stringContaining('43'))
  })

  it('hides edit actions from viewers', () => {
    mocks.role = 'Viewer'
    renderPage(<ContractsListPage />)

    expect(screen.queryByRole('button', { name: /^Delete contract/ })).not.toBeInTheDocument()
  })

  it('amend dialog: Extension start date is locked to the current end date and the end date must be after it', async () => {
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: 'Amend contract 42-0' })[0])

    const dialog = await screen.findByRole('dialog', { hidden: true })
    const start = within(dialog).getByLabelText(/Start Date of Contract/, { selector: 'input' }) as HTMLInputElement
    const end = within(dialog).getByLabelText(/End Date of Contract/, { selector: 'input' }) as HTMLInputElement
    expect(start).toHaveAttribute('readonly')
    expect(start.value).toBe('2026-11-05')
    expect(within(dialog).getByText('End date is required to extend a contract.')).toBeInTheDocument()

    await user.type(end, '2026-11-05')
    expect(within(dialog).getByText('New End date must be after the current end date.')).toBeInTheDocument()
  })

  it('an unsaved amendment version offers Create and keeps its Hotel and Disaster Response fixed', () => {
    renderPage(
      <ContractFormDialog mode="edit" isAmendmentDraft open onOpenChange={vi.fn()} initialValue={EMPTY_CONTRACT_FORM}
        contractNumber={42} version={1} isSubmitting={false} onSubmit={vi.fn()} />,
    )
    const dialog = screen.getByRole('dialog')

    expect(dialog).toHaveTextContent('New Contract Version (not saved)')
    expect(within(dialog).getByRole('button', { name: 'Create' })).toBeInTheDocument()
    expect(within(dialog).getByRole('tab', { name: 'Hotel' })).toBeInTheDocument()
    expect(within(dialog).getByRole('tab', { name: 'Terms' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('tab', { name: 'Lodging Requests' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('combobox', { name: /Disaster Response/ })).toBeDisabled()
  })

  it('amend dialog: Cancellation cannot end after the current end date', async () => {
    const user = renderPage(<ContractsListPage />)
    await user.click(screen.getAllByRole('button', { name: 'Amend contract 42-0' })[0])
    const dialog = await screen.findByRole('dialog', { hidden: true })
    await user.click(await within(dialog).findByRole('button', { name: 'Cancellation', hidden: true }))

    const start = within(dialog).getByLabelText(/Start Date of Contract/, { selector: 'input' }) as HTMLInputElement
    const end = within(dialog).getByLabelText(/End Date of Contract/, { selector: 'input' }) as HTMLInputElement
    expect(start).not.toHaveAttribute('readonly')
    expect(end.value).toBe('2026-11-05')
    expect(within(dialog).getByText('Start date is required to cancel a contract.')).toBeInTheDocument()

    await user.type(start, '2026-11-03')
    await user.clear(end)
    await user.type(end, '2026-11-09')
    expect(within(dialog).getByText('New End Date cannot be after the current end date.')).toBeInTheDocument()
  })
})

// ---- Home ------------------------------------------------------------------------------------------

describe('Home screen', () => {
  const kpi = (label: string) => screen.getByText(label).closest('[class*="fui-Card"]') as HTMLElement

  it('shows the tile counts the API works out', () => {
    renderPage(<HomePage />)

    expect(within(kpi('Active Disaster Operations')).getByText('1')).toBeInTheDocument()
    expect(within(kpi('Active Contracts')).getByText('1')).toBeInTheDocument()
    expect(within(kpi('Inactive Contracts')).getByText('1')).toBeInTheDocument()
    expect(within(kpi('Current Active Staff Rooms')).getByText('3')).toBeInTheDocument()
    expect(within(kpi('Current Inactive Staff Rooms')).getByText('5')).toBeInTheDocument()
    expect(within(kpi('New Lodging Requests')).getByText('1')).toBeInTheDocument()
    expect(within(kpi('Housed Clients')).getByText('1')).toBeInTheDocument()
    expect(within(kpi('Hotels')).getByText('1')).toBeInTheDocument()
  })

  it('navigates to the filtered screen with a Home breadcrumb when a tile is clicked', async () => {
    const user = renderPage(<HomePage />)

    await user.click(screen.getByText('Inactive Contracts'))

    expect(screen.getByTestId('location')).toHaveTextContent('/contracts {"availability":"Inactive","fromLabel":"Home"}')
  })

  it('shows only the reports flagged for Home and opens one with a Home breadcrumb', async () => {
    const user = renderPage(<HomePage />)

    expect(screen.queryByText('Menu Only Report')).not.toBeInTheDocument()
    await user.click(screen.getByText('Accrual Report'))

    expect(screen.getByTestId('location')).toHaveTextContent('/reports/11 {"fromLabel":"Home"}')
  })

  it('hides the Reports section when no report is flagged for Home', () => {
    mocks.data.reports = []
    renderPage(<HomePage />)

    expect(screen.queryByRole('heading', { name: 'Reports' })).not.toBeInTheDocument()
  })
})

// ---- Settings --------------------------------------------------------------------------------------

describe('Settings screen', () => {
  it('shows only the settings table to admins (no environment/roles/feature-flag cards)', () => {
    renderPage(<SettingsPage />)

    expect(screen.getByText('Application Settings')).toBeInTheDocument()
    expect(screen.queryByText('Roles')).not.toBeInTheDocument()
    expect(screen.queryByText('Environment')).not.toBeInTheDocument()
    expect(screen.queryByText('Disaster Response Feature Flags')).not.toBeInTheDocument()
  })

  it.each(['FullAccess', 'Viewer'] as const)('requires admin (%s sees a warning)', (role) => {
    mocks.role = role
    renderPage(<SettingsPage />)

    expect(screen.getByText('Admin access required')).toBeInTheDocument()
    expect(screen.queryByText('Application Settings')).not.toBeInTheDocument()
  })

  it('lists each setting key with its value and flags empty values', () => {
    renderPage(<SettingsPage />)

    expect(screen.getByText('EmailFrom')).toBeInTheDocument()
    expect(screen.getByText('ops@example.org')).toBeInTheDocument()
    expect(screen.getAllByText('(not set)').length).toBeGreaterThan(0)
  })

  it('edits a welcome message in the rich text editor without showing its HTML in the grid', async () => {
    mocks.data.appSettings = [
      { id: 9, key: 'WelcomeMessage', displayName: 'Welcome Message', value: '<h2>Hello</h2>', description: null, modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
    ]
    const user = renderPage(<SettingsPage />)

    expect(screen.getByText('Formatted message')).toBeInTheDocument()
    expect(screen.queryByText('<h2>Hello</h2>')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Edit WelcomeMessage' }))
    expect(screen.getByRole('textbox', { name: 'Value' })).toContainHTML('<h2>Hello</h2>')
  })

  it('filters rows with the search box', async () => {
    const user = renderPage(<SettingsPage />)

    await user.type(screen.getByRole('textbox', { name: 'Search table' }), 'ops@')

    expect(screen.getByText('EmailFrom')).toBeInTheDocument()
    expect(screen.queryByText('Administrators')).not.toBeInTheDocument()
  })

  it('shows each setting by its display name (falling back to the key), wrapping long names inside the name column', () => {
    mocks.data.appSettings = [
      { id: 1, key: 'DRResEmailTo', displayName: 'DR Reservation Email To', value: 'dr@example.org', description: 'Role', modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
      { id: 2, key: 'Legacy', value: 'x', description: null, modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
    ]
    renderPage(<SettingsPage />)

    const name = screen.getByText('DR Reservation Email To')
    expect(screen.queryByText('DRResEmailTo')).not.toBeInTheDocument()
    expect(screen.getByText('Legacy')).toBeInTheDocument()
    // The name cell wraps (never nowrap) and clips, so it cannot run over the value column.
    const cell = name.closest('[role="gridcell"], td') as HTMLElement
    expect(cell.style.whiteSpace).toBe('normal')
    expect(cell.style.overflowWrap).toBe('anywhere')
    expect(cell.style.overflow).toBe('hidden')
    // Controls are still addressed by key.
    expect(screen.getByRole('button', { name: 'Edit DRResEmailTo' })).toBeInTheDocument()
  })

  it('finds a setting by its display name', async () => {
    mocks.data.appSettings = [
      { id: 1, key: 'EmailFrom', displayName: 'Email From', value: 'ops@example.org', description: null, modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
      { id: 2, key: 'DRResEmailTo', displayName: 'DR Reservation Email To', value: '', description: null, modifiedAtUtc: '2026-11-08T00:00:00Z', modifiedBy: 'a' },
    ]
    const user = renderPage(<SettingsPage />)

    await user.type(screen.getByPlaceholderText('Search table'), 'reservation')

    expect(screen.getByText('DR Reservation Email To')).toBeInTheDocument()
    expect(screen.queryByText('Email From')).not.toBeInTheDocument()
  })

  it('shows keys as plain text with a per-row edit icon and no editor until one is clicked', () => {
    renderPage(<SettingsPage />)

    expect(screen.getByRole('button', { name: 'Edit EmailFrom' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit DRResEmailTo' })).toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Value' })).not.toBeInTheDocument()
  })

  it('opens the editor below the grid with the current value and saves the new value', async () => {
    const user = renderPage(<SettingsPage />)

    await user.click(screen.getByRole('button', { name: 'Edit EmailFrom' }))
    const editor = screen.getByRole('region', { name: 'Edit EmailFrom' })
    const box = within(editor).getByRole('textbox', { name: 'Value' })
    expect(box).toHaveValue('ops@example.org')
    await user.clear(box)
    await user.type(box, 'new@example.org')
    await user.click(within(editor).getByRole('button', { name: 'Save' }))

    expect(mocks.mutations.useUpdateAppSetting.mutate).toHaveBeenCalledWith({ id: 1, value: 'new@example.org' }, expect.anything())
  })

  it('keeps the mailbox polling switch and interval on the Settings page as their own rows', () => {
    renderPage(<SettingsPage />)

    expect(screen.getByRole('button', { name: 'Edit MailboxImportEnabled' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit MailboxImportPollMinutes' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit MailboxImport' })).not.toBeInTheDocument()
  })

  it('gives the signing tools\' settings no rows of their own, only Signing Provider', () => {
    renderPage(<SettingsPage />)

    expect(screen.getByRole('button', { name: 'Edit DocumentSigningProvider' })).toBeInTheDocument()
    for (const key of [...PANDADOC_KEYS, ...DOCUSIGN_KEYS]) expect(screen.queryByRole('button', { name: `Edit ${key}` })).not.toBeInTheDocument()
  })

  it.each(['DocuSignRecipient', 'front desk'])('finds Signing Provider when searching for a signing tool setting (%s)', async (term) => {
    const user = renderPage(<SettingsPage />)

    await user.type(screen.getByRole('textbox', { name: 'Search table' }), term)

    expect(screen.getByRole('button', { name: 'Edit DocumentSigningProvider' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit EmailFrom' })).not.toBeInTheDocument()
  })

  const openSigning = async () => {
    const user = renderPage(<SettingsPage />)
    await user.click(screen.getByRole('button', { name: 'Edit DocumentSigningProvider' }))
    const editor = within(screen.getByRole('region', { name: 'Edit DocumentSigningProvider' }))
    const choose = async (tool: string) => {
      await user.click(editor.getByRole('combobox', { name: 'Signing Provider' }))
      await user.click(await screen.findByRole('option', { name: tool }))
    }
    return { user, editor, choose }
  }

  it('shows the chosen signing tool\'s settings and templates below the choice, changing with it before anything is saved', async () => {
    const { editor, choose } = await openSigning()

    for (const key of PANDADOC_KEYS) expect(editor.getAllByLabelText(key).length).toBeGreaterThan(0)
    for (const key of DOCUSIGN_KEYS) expect(editor.queryAllByLabelText(key)).toHaveLength(0)
    expect(editor.getByRole('region', { name: 'PandaDoc templates' })).toBeInTheDocument()

    await choose('DocuSign')

    for (const key of DOCUSIGN_KEYS) expect(editor.getAllByLabelText(key).length).toBeGreaterThan(0)
    for (const key of PANDADOC_KEYS) expect(editor.queryAllByLabelText(key)).toHaveLength(0)
    expect(editor.getByRole('region', { name: 'DocuSign templates' })).toBeInTheDocument()
    expect(mocks.mutations.useUpdateAppSettings.mutate).not.toHaveBeenCalled()
  })

  it('treats a blank signing provider as PandaDoc', async () => {
    mocks.data.appSettings = SETTINGS.map((s) => (s.key === 'DocumentSigningProvider' ? { ...s, value: '' } : s))
    const { editor } = await openSigning()

    expect(editor.getByLabelText('PandaDocApiKey')).toBeInTheDocument()
  })

  it('saves the chosen tool\'s changed settings first and the switch last, leaving out edits to the other tool', async () => {
    const { user, editor, choose } = await openSigning()

    await user.type(editor.getByLabelText('DocumentSigningRecipientRole'), ' edited')
    await choose('DocuSign')
    await user.type(editor.getByLabelText('DocuSignUserId'), 'u-1')
    await user.click(editor.getByRole('button', { name: 'Save' }))

    expect(mocks.mutations.useUpdateAppSettings.mutate).toHaveBeenCalledWith([{ id: 23, value: 'u-1' }, { id: 20, value: 'DocuSign' }], expect.anything())
  })

  it('never shows the saved API key, and replaces or removes it only when asked', async () => {
    const { user, editor } = await openSigning()
    const key = editor.getByLabelText('PandaDocApiKey')
    expect(key).toHaveValue('')
    expect(key).toHaveAttribute('type', 'password')
    expect(key).toHaveAttribute('placeholder', expect.stringContaining('Saved'))

    await user.type(key, 'x')
    await user.clear(key)
    expect(editor.getByRole('button', { name: 'Save' })).toBeDisabled() // blank keeps the saved one

    await user.type(key, 'new-key')
    await user.click(editor.getByRole('button', { name: 'Save' }))
    expect(mocks.mutations.useUpdateAppSettings.mutate).toHaveBeenLastCalledWith([{ id: 15, value: 'new-key' }], expect.anything())

    await user.click(editor.getByRole('button', { name: 'Remove the saved PandaDocApiKey' }))
    await user.click(editor.getByRole('button', { name: 'Save' }))
    expect(mocks.mutations.useUpdateAppSettings.mutate).toHaveBeenLastCalledWith([{ id: 15, value: '' }], expect.anything())
  })

  it('has nothing to save until something changes, and closes without saving', async () => {
    const { user, editor } = await openSigning()

    expect(editor.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.click(editor.getByRole('button', { name: 'Close' }))

    expect(mocks.mutations.useUpdateAppSettings.mutate).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Edit DocumentSigningProvider' })).not.toBeInTheDocument()
  })

  it('shows no Email, Mailbox Import or PandaDoc rows', () => {
    renderPage(<SettingsPage />)

    for (const label of ['Email', 'Mailbox Import', 'PandaDoc']) {
      expect(screen.queryByRole('button', { name: `Edit ${label}` })).not.toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: 'Edit EmailFrom' })).toBeInTheDocument()
  })

  it('cancel closes the editor without saving', async () => {
    const user = renderPage(<SettingsPage />)

    await user.click(screen.getByRole('button', { name: 'Edit EmailFrom' }))
    await user.type(screen.getByRole('textbox', { name: 'Value' }), 'x')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('region', { name: 'Edit EmailFrom' })).not.toBeInTheDocument()
    expect(mocks.mutations.useUpdateAppSetting?.mutate).not.toHaveBeenCalled()
  })

  it('switching to another setting replaces the editor contents', async () => {
    const user = renderPage(<SettingsPage />)

    await user.click(screen.getByRole('button', { name: 'Edit EmailFrom' }))
    await user.click(screen.getByRole('button', { name: 'Edit DRResEmailTo' }))

    expect(screen.queryByRole('region', { name: 'Edit EmailFrom' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Edit DRResEmailTo' })).getByRole('textbox', { name: 'Value' })).toHaveValue('')
  })
})

// ---- Audit Logs ------------------------------------------------------------------------------------------

describe('Audit Logs screen', () => {
  it('shows audit entries to admins', () => {
    renderPage(<AuditLogsPage />)

    expect(screen.getByText('jane')).toBeInTheDocument()
    expect(screen.getByText('Hotel')).toBeInTheDocument()
    expect(screen.getByText('New')).toBeInTheDocument()
  })

  it.each(['FullAccess', 'Viewer'] as const)('requires admin (%s sees a warning)', (role) => {
    mocks.role = role
    renderPage(<AuditLogsPage />)

    expect(screen.getByText('Admin access required')).toBeInTheDocument()
    expect(screen.queryByText('jane')).not.toBeInTheDocument()
  })
})
