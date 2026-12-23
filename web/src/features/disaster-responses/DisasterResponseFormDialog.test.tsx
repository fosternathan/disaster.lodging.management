import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button, FluentProvider, webLightTheme } from '@fluentui/react-components'
import { OpenRegular } from '@fluentui/react-icons'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AxiosError, type AxiosResponse } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLIENT_STATUS_LABELS } from '../../api/labels'
import type { Client, Contract, DisasterResponse, LodgingRequest } from '../../api/types'

const mocks = vi.hoisted(() => ({
  clients: [] as unknown[],
  lodgingRequests: [] as unknown[],
  contracts: [] as unknown[],
  hotels: [] as unknown[],
  disasterResponses: [] as unknown[],
  downloadCsv: vi.fn(),
  users: [] as string[],
  updateMutation: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null as unknown },
  deleteMutation: {
    mutate: vi.fn(),
    reset: vi.fn(),
    isPending: false,
    isError: false,
    error: null as unknown,
  },
}))

vi.mock('../clients/clients.api', () => ({ useClients: () => ({ data: mocks.clients }) }))
vi.mock('../contracts/contracts.api', () => ({ useContracts: () => ({ data: mocks.contracts }) }))
vi.mock('../lodging-requests/lodgingRequests.api', () => ({ useLodgingRequests: () => ({ data: mocks.lodgingRequests }) }))
vi.mock('../hotels/hotels.api', () => ({ useHotels: () => ({ data: mocks.hotels }) }))
vi.mock('../../components/downloadCsv', () => ({ downloadCsv: mocks.downloadCsv }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: true, canEdit: true }) }))
vi.mock('./disasterResponses.api', () => {
  const mutation = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, isError: false, error: null }
  return {
    useDisasterResponses: () => ({ data: mocks.disasterResponses, isLoading: false, isError: false }),
    useCreateDisasterResponse: () => mutation,
    useUpdateDisasterResponse: () => mocks.updateMutation,
    useSetFeatureFlag: () => mutation,
    useDeleteDisasterResponse: () => mocks.deleteMutation,
    useDisasterResponseUsers: () => ({ data: mocks.users, isLoading: false, isError: false }),
    useSetDisasterResponseUsers: () => mutation,
  }
})

import { DisasterResponseFormDialog } from './DisasterResponseFormDialog'
import { DisasterResponsesListPage } from './DisasterResponsesListPage'

function makeClient(overrides: Partial<Client>): Client {
  return {
    id: 1, disasterResponseId: 7, firstName: 'First', lastName: 'Last', status: 'New',
    numberOfPeople: 1, numberOfVehicles: 0, numberOfPets: 0, needsAdaRoom: false,
    lengthOfStayDays: 1, numberOfRooms: 1, createdAtUtc: '', createdBy: '', modifiedAtUtc: '',
    ...overrides,
  } as Client
}

const ALEX = makeClient({ id: 11, firstName: 'Alex', lastName: 'Smith', status: 'CheckedIn', roomNumber: '101', checkInDate: '2026-11-01' })
const BETH = makeClient({ id: 12, firstName: 'Beth', lastName: 'Jones', status: 'New', roomNumber: null })

const DR = { id: 7, name: 'Winter Storm Relief', drNumber: 789, fiscalYear: 2025, status: 'Open', featureFlags: [] } as unknown as DisasterResponse

/** Shows the current router location so tests can assert navigation + history state. */
function LocationProbe() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <div>
      <span data-testid="pathname">{location.pathname}</span>
      <span data-testid="state">{JSON.stringify(location.state ?? null)}</span>
      <button onClick={() => navigate(-1)}>Back</button>
    </div>
  )
}

function renderDialog(initialTab?: 'details' | 'clients' | 'contracts' | 'lodgingRequests') {
  return render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={['/disaster-responses']}>
        <Routes>
          <Route
            path="/disaster-responses"
            element={
              <>
                <LocationProbe />
                <DisasterResponseFormDialog
                  mode="edit"
                  open
                  onOpenChange={() => {}}
                  initialValue={{ name: DR.name, drNumber: DR.drNumber, fiscalYear: DR.fiscalYear, status: DR.status, allowStaffRequests: true, allowClientRequests: true }}
                  isSubmitting={false}
                  onSubmit={() => {}}
                  disasterResponseId={DR.id}
                  initialTab={initialTab}
                />
              </>
            }
          />
          <Route path="/clients" element={<LocationProbe />} />
          <Route path="/lodging-requests" element={<LocationProbe />} />
          <Route path="/contracts" element={<LocationProbe />} />
          <Route path="/hotels" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </FluentProvider>,
  )
}

async function openClientsTab() {
  const user = userEvent.setup()
  renderDialog()
  await user.click(screen.getByRole('tab', { name: /^Clients/ }))
  return user
}

/** Client names in the grid's body rows, in display order. */
function gridNames() {
  // hidden: true — while a Fluent popover/listbox portal is open, the Dialog's modalizer may mark content aria-hidden.
  const [, ...bodyRows] = screen.getAllByRole('row', { hidden: true })
  return bodyRows.map((row) => within(row).getAllByRole('cell', { hidden: true })[1].textContent)
}

describe('Disaster Response details — Clients grid', () => {
  beforeEach(() => {
    mocks.clients = [ALEX, BETH]
    mocks.disasterResponses = [DR]
  })
  afterEach(() => cleanup())

  it('shows how many Clients the Disaster Response has on its tab', () => {
    renderDialog()
    expect(screen.getByRole('tab', { name: 'Clients (2)' })).toBeInTheDocument()
  })

  it('renders the related clients in the shared grid with its toolbar', async () => {
    await openClientsTab()

    expect(screen.getByRole('combobox')).toHaveDisplayValue('5 of 5 columns shown')
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeInTheDocument()
    for (const header of ['Name', 'Status', 'Room', 'Check In', 'Check Out']) {
      expect(screen.getByRole('columnheader', { name: new RegExp(header) })).toBeInTheDocument()
    }
    expect(screen.getByText(CLIENT_STATUS_LABELS.CheckedIn)).toBeInTheDocument()
    expect(screen.getByText('101')).toBeInTheDocument()
  })

  it('shows a message instead of an empty grid when there are no clients', async () => {
    mocks.clients = []
    await openClientsTab()

    expect(screen.getByText('No Clients are associated with this Disaster Response.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Export CSV/ })).not.toBeInTheDocument()
  })

  it('sorts by name ascending by default and toggles on header click', async () => {
    const user = await openClientsTab()
    expect(gridNames()).toEqual(['Jones, Beth', 'Smith, Alex'])

    await user.click(screen.getByRole('columnheader', { name: /Name/ }))

    expect(gridNames()).toEqual(['Smith, Alex', 'Jones, Beth'])
  })

  it('filters rows with the per-column filter', async () => {
    const user = await openClientsTab()

    await user.click(screen.getByRole('button', { name: 'Filter Name' }))
    await user.type(await screen.findByPlaceholderText('Contains...'), 'smith')

    expect(gridNames()).toEqual(['Smith, Alex'])
  })

  it('hides a column from the Columns dropdown and updates the count', async () => {
    const user = await openClientsTab()

    await user.click(screen.getByRole('combobox'))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Room', hidden: true }))

    expect(screen.getByRole('combobox', { hidden: true })).toHaveDisplayValue('4 of 5 columns shown')
    expect(screen.queryByRole('columnheader', { name: /^Room/, hidden: true })).not.toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /^Name/, hidden: true })).toBeInTheDocument()
  })

  it('exports the visible columns and sorted rows to CSV', async () => {
    const user = await openClientsTab()

    await user.click(screen.getByRole('button', { name: /Export CSV/ }))

    expect(mocks.downloadCsv).toHaveBeenCalledWith(
      'disaster-response-7-clients.csv',
      ['Name', 'Status', 'Room', 'Check In', 'Check Out'],
      [
        ['Jones, Beth', CLIENT_STATUS_LABELS.New, '', '', ''],
        ['Smith, Alex', CLIENT_STATUS_LABELS.CheckedIn, '101', '2026-11-01', ''],
      ],
    )
  })

  it('renders a primary (theme color) Go to button per client', async () => {
    await openClientsTab()

    const button = screen.getByRole('button', { name: 'Go to Alex Smith' })
    expect(screen.getByRole('button', { name: 'Go to Beth Jones' })).toBeInTheDocument()

    // Fluent's "primary" appearance is the brand/theme-colored button; its Griffel classes are deterministic,
    // so the grid button must carry exactly the classes of a reference primary button with the same props.
    render(
      <FluentProvider theme={webLightTheme}>
        <Button appearance="primary" size="small" icon={<OpenRegular />} aria-label="reference-primary" />
        <Button appearance="subtle" size="small" icon={<OpenRegular />} aria-label="reference-subtle" />
      </FluentProvider>,
    )
    expect(button.className).toBe(screen.getByRole('button', { name: 'reference-primary' }).className)
    expect(button.className).not.toBe(screen.getByRole('button', { name: 'reference-subtle' }).className)
  })

  it('navigates to the client with breadcrumb + filter state when Go to is clicked', async () => {
    const user = await openClientsTab()

    await user.click(screen.getByRole('button', { name: 'Go to Alex Smith' }))

    expect(screen.getByTestId('pathname')).toHaveTextContent('/clients')
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({
      editId: ALEX.id,
      disasterResponseId: DR.id,
      fromLabel: 'Disaster Response Winter Storm Relief',
    })
  })

  it('stamps the Disaster Response history entry so Back returns to its Clients tab', async () => {
    const user = await openClientsTab()

    await user.click(screen.getByRole('button', { name: 'Go to Alex Smith' }))
    // The closing dialog's modalizer keeps aria-hidden on the page while it animates out, so include hidden elements.
    await user.click(await screen.findByRole('button', { name: 'Back', hidden: true }))

    expect(screen.getByTestId('pathname')).toHaveTextContent('/disaster-responses')
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({ editId: DR.id, tab: 'clients' })
  })

  it('opens directly on the Clients tab when initialTab is clients', () => {
    renderDialog('clients')

    expect(screen.getByRole('tab', { name: /^Clients/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Go to Alex Smith' })).toBeInTheDocument()
  })

  it('reopens the Disaster Response dialog on the Clients tab when returning from a client', () => {
    render(
      <FluentProvider theme={webLightTheme}>
        <MemoryRouter initialEntries={[{ pathname: '/disaster-responses', state: { editId: DR.id, tab: 'clients' } }]}>
          <Routes>
            <Route path="/disaster-responses" element={<DisasterResponsesListPage />} />
          </Routes>
        </MemoryRouter>
      </FluentProvider>,
    )

    expect(screen.getByRole('dialog')).toHaveTextContent('Edit Disaster Response')
    expect(screen.getByRole('tab', { name: /^Clients/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Go to Alex Smith' })).toBeInTheDocument()
  })
})

function makeRequest(overrides: Partial<LodgingRequest>): LodgingRequest {
  return {
    id: 1, requestId: 'R-1', disasterResponseId: 7, requestorEmail: 'r@example.com', requestDate: '2026-11-01',
    actionType: 'New', status: 'New', ...overrides,
  } as LodgingRequest
}

const OLDER_REQUEST = makeRequest({ id: 21, requestId: '789-25C-Smith-01', clientDisplayName: 'Smith, Alex', actionType: 'CheckIn', status: 'InProgress', requestDate: '2026-11-01' })
const NEWER_REQUEST = makeRequest({ id: 22, requestId: '789-25S-0002', clientDisplayName: null, staffRequestNumber: 'VCN-9', actionType: 'RoomHotelMove', status: 'Completed', requestDate: '2026-11-05' })

/** Request Ids in the grid's body rows, in display order. */
function gridRequestIds() {
  const [, ...bodyRows] = screen.getAllByRole('row', { hidden: true })
  return bodyRows.map((row) => within(row).getAllByRole('cell', { hidden: true })[1].textContent)
}

describe('Disaster Response details — Lodging Requests grid', () => {
  beforeEach(() => {
    mocks.lodgingRequests = [OLDER_REQUEST, NEWER_REQUEST]
    mocks.disasterResponses = [DR]
  })
  afterEach(() => cleanup())

  it('shows how many Lodging Requests the Disaster Response has on its tab', () => {
    renderDialog()
    expect(screen.getByRole('tab', { name: 'Lodging Requests (2)' })).toBeInTheDocument()
  })

  async function openLodgingRequestsTab() {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('tab', { name: /^Lodging Requests/ }))
    return user
  }

  it('renders the related requests in the shared grid with its toolbar and friendly labels', async () => {
    await openLodgingRequestsTab()

    expect(screen.getByRole('combobox')).toHaveDisplayValue('5 of 5 columns shown')
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeInTheDocument()
    for (const header of ['Request Id', 'Requestor', 'Type', 'Status', 'Request Date']) {
      expect(screen.getByRole('columnheader', { name: new RegExp(header) })).toBeInTheDocument()
    }
    expect(screen.getByText('In Progress')).toBeInTheDocument()
    expect(screen.getByText('Room/Hotel Move')).toBeInTheDocument()
  })

  it('falls back from client name to staff request number for the requestor', async () => {
    await openLodgingRequestsTab()

    expect(screen.getByText('Smith, Alex')).toBeInTheDocument()
    expect(screen.getByText('VCN-9')).toBeInTheDocument()
  })

  it('shows a message instead of an empty grid when there are no requests', async () => {
    mocks.lodgingRequests = []
    await openLodgingRequestsTab()

    expect(screen.getByText('No Lodging Requests are associated with this Disaster Response.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Export CSV/ })).not.toBeInTheDocument()
  })

  it('sorts newest first by default and toggles on header click', async () => {
    const user = await openLodgingRequestsTab()
    expect(gridRequestIds()).toEqual([NEWER_REQUEST.requestId, OLDER_REQUEST.requestId])

    await user.click(screen.getByRole('columnheader', { name: /Request Date/ }))

    expect(gridRequestIds()).toEqual([OLDER_REQUEST.requestId, NEWER_REQUEST.requestId])
  })

  it('exports the visible columns and sorted rows to CSV without the Go to column', async () => {
    const user = await openLodgingRequestsTab()

    await user.click(screen.getByRole('button', { name: /Export CSV/ }))

    expect(mocks.downloadCsv).toHaveBeenCalledWith(
      'disaster-response-7-lodging-requests.csv',
      ['Request Id', 'Requestor', 'Type', 'Status', 'Request Date'],
      [
        [NEWER_REQUEST.requestId, 'VCN-9', 'Room/Hotel Move', 'Completed', '2026-11-05'],
        [OLDER_REQUEST.requestId, 'Smith, Alex', 'Check In', 'In Progress', '2026-11-01'],
      ],
    )
  })

  it('navigates to the request with breadcrumb + filter state when Go to is clicked', async () => {
    const user = await openLodgingRequestsTab()

    await user.click(screen.getByRole('button', { name: `Go to ${OLDER_REQUEST.requestId}` }))

    expect(screen.getByTestId('pathname')).toHaveTextContent('/lodging-requests')
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({
      editId: OLDER_REQUEST.id,
      disasterResponseId: DR.id,
      fromLabel: 'Disaster Response Winter Storm Relief',
    })
  })

  it('stamps the Disaster Response history entry so Back returns to its Lodging Requests tab', async () => {
    const user = await openLodgingRequestsTab()

    await user.click(screen.getByRole('button', { name: `Go to ${OLDER_REQUEST.requestId}` }))
    await user.click(await screen.findByRole('button', { name: 'Back', hidden: true }))

    expect(screen.getByTestId('pathname')).toHaveTextContent('/disaster-responses')
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({ editId: DR.id, tab: 'lodgingRequests' })
  })

  it('reopens the Disaster Response dialog on the Lodging Requests tab when returning from a request', () => {
    render(
      <FluentProvider theme={webLightTheme}>
        <MemoryRouter initialEntries={[{ pathname: '/disaster-responses', state: { editId: DR.id, tab: 'lodgingRequests' } }]}>
          <Routes>
            <Route path="/disaster-responses" element={<DisasterResponsesListPage />} />
          </Routes>
        </MemoryRouter>
      </FluentProvider>,
    )

    expect(screen.getByRole('tab', { name: /^Lodging Requests/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: `Go to ${OLDER_REQUEST.requestId}` })).toBeInTheDocument()
  })
})

function makeContract(overrides: Partial<Contract>): Contract {
  return {
    id: 1, contractId: 100, version: 1, disasterResponseId: 7, hotelId: 1, hotelName: 'Harbor Inn',
    startDate: '2026-11-01', endDate: '2026-11-30', status: 'Draft', ...overrides,
  } as Contract
}

const OLDER_CONTRACT = makeContract({ id: 31, contractId: 101, hotelName: 'Harbor Inn', startDate: '2026-10-01', endDate: '2026-10-31', status: 'Executed' })
const NEWER_CONTRACT = makeContract({ id: 32, contractId: 102, hotelName: null, startDate: '2026-11-05', endDate: '2026-12-05', status: 'Sent' })

/** Contracts (id-version) in the grid's body rows, in display order. */
function gridContractIds() {
  const [, ...bodyRows] = screen.getAllByRole('row', { hidden: true })
  return bodyRows.map((row) => within(row).getAllByRole('cell', { hidden: true })[1].textContent)
}

describe('Disaster Response details — Contracts grid', () => {
  beforeEach(() => {
    mocks.contracts = [OLDER_CONTRACT, NEWER_CONTRACT]
    mocks.disasterResponses = [DR]
  })
  afterEach(() => cleanup())

  it('shows how many Contracts the Disaster Response has on its tab', () => {
    renderDialog()
    expect(screen.getByRole('tab', { name: 'Contracts (2)' })).toBeInTheDocument()
  })

  async function openContractsTab() {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('tab', { name: /^Contracts/ }))
    return user
  }

  it('renders the related contracts in the shared grid with its toolbar and friendly status', async () => {
    await openContractsTab()

    expect(screen.getByRole('combobox')).toHaveDisplayValue('5 of 5 columns shown')
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeInTheDocument()
    for (const header of ['Contract', 'Hotel', 'Start Date', 'End Date', 'Signed Status']) {
      expect(screen.getByRole('columnheader', { name: new RegExp(header) })).toBeInTheDocument()
    }
    expect(screen.getByText('Executed')).toBeInTheDocument()
    expect(screen.getByText('Sent')).toBeInTheDocument()
  })

  it('shows a message instead of an empty grid when there are no contracts', async () => {
    mocks.contracts = []
    await openContractsTab()

    expect(screen.getByText('No Contracts are associated with this Disaster Response.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Export CSV/ })).not.toBeInTheDocument()
  })

  it('sorts newest start date first by default and toggles on header click', async () => {
    const user = await openContractsTab()
    expect(gridContractIds()).toEqual(['102-1', '101-1'])

    await user.click(screen.getByRole('columnheader', { name: /Start Date/ }))

    expect(gridContractIds()).toEqual(['101-1', '102-1'])
  })

  it('exports the visible columns and sorted rows to CSV without the Go to column', async () => {
    const user = await openContractsTab()

    await user.click(screen.getByRole('button', { name: /Export CSV/ }))

    expect(mocks.downloadCsv).toHaveBeenCalledWith(
      'disaster-response-7-contracts.csv',
      ['Contract', 'Hotel', 'Start Date', 'End Date', 'Signed Status'],
      [
        ['102-1', '', '2026-11-05', '2026-12-05', 'Sent'],
        ['101-1', 'Harbor Inn', '2026-10-01', '2026-10-31', 'Executed'],
      ],
    )
  })

  it('navigates to the contract with breadcrumb + filter state when Go to is clicked', async () => {
    const user = await openContractsTab()

    await user.click(screen.getByRole('button', { name: 'Go to contract 101-1' }))

    expect(screen.getByTestId('pathname')).toHaveTextContent('/contracts')
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({
      editId: OLDER_CONTRACT.id,
      disasterResponseId: DR.id,
      fromLabel: 'Disaster Response Winter Storm Relief',
    })
  })

  it('stamps the Disaster Response history entry so Back returns to its Contracts tab', async () => {
    const user = await openContractsTab()

    await user.click(screen.getByRole('button', { name: 'Go to contract 101-1' }))
    await user.click(await screen.findByRole('button', { name: 'Back', hidden: true }))

    expect(screen.getByTestId('pathname')).toHaveTextContent('/disaster-responses')
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({ editId: DR.id, tab: 'contracts' })
  })

  it('reopens the Disaster Response dialog on the Contracts tab when returning from a contract', () => {
    render(
      <FluentProvider theme={webLightTheme}>
        <MemoryRouter initialEntries={[{ pathname: '/disaster-responses', state: { editId: DR.id, tab: 'contracts' } }]}>
          <Routes>
            <Route path="/disaster-responses" element={<DisasterResponsesListPage />} />
          </Routes>
        </MemoryRouter>
      </FluentProvider>,
    )

    expect(screen.getByRole('tab', { name: /^Contracts/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Go to contract 101-1' })).toBeInTheDocument()
  })
})

function renderListPage() {
  return render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={['/disaster-responses']}>
        <Routes>
          <Route path="/disaster-responses" element={<DisasterResponsesListPage />} />
        </Routes>
      </MemoryRouter>
    </FluentProvider>,
  )
}

describe('Disaster Responses grid — delete', () => {
  beforeEach(() => {
    mocks.disasterResponses = [DR]
    mocks.deleteMutation.mutate.mockReset()
    mocks.deleteMutation.isError = false
    mocks.deleteMutation.error = null
  })
  afterEach(() => cleanup())

  it('shows a Delete button per row for admins', () => {
    renderListPage()

    expect(screen.getByRole('button', { name: `Delete ${DR.name}` })).toBeInTheDocument()
  })

  it('asks for confirmation before deleting', async () => {
    const user = userEvent.setup()
    renderListPage()

    await user.click(screen.getByRole('button', { name: `Delete ${DR.name}` }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Delete Disaster Response')
    expect(dialog).toHaveTextContent('789-2025 Winter Storm Relief')
    expect(mocks.deleteMutation.mutate).not.toHaveBeenCalled()
  })

  it('deletes the Disaster Response when confirmed and closes the dialog on success', async () => {
    mocks.deleteMutation.mutate.mockImplementation((_id: number, options?: { onSuccess?: () => void }) => options?.onSuccess?.())
    const user = userEvent.setup()
    renderListPage()

    await user.click(screen.getByRole('button', { name: `Delete ${DR.name}` }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(mocks.deleteMutation.mutate).toHaveBeenCalledWith(DR.id, expect.anything()))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('does not delete when cancelled', async () => {
    const user = userEvent.setup()
    renderListPage()

    await user.click(screen.getByRole('button', { name: `Delete ${DR.name}` }))
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    expect(mocks.deleteMutation.mutate).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it("shows the API's reason when the delete is rejected (e.g. records attached)", async () => {
    const reason = 'Cannot delete a Disaster Response with Clients, Lodging Requests, or Contracts attached.'
    mocks.deleteMutation.isError = true
    mocks.deleteMutation.error = new AxiosError('Conflict', '409', undefined, undefined, { status: 409, data: reason } as AxiosResponse)
    const user = userEvent.setup()
    renderListPage()

    await user.click(screen.getByRole('button', { name: `Delete ${DR.name}` }))

    expect(within(await screen.findByRole('dialog')).getByText(reason)).toBeInTheDocument()
  })
})

describe('Disaster Responses grid — DR user columns', () => {
  beforeEach(() => {
    mocks.disasterResponses = [{ ...DR, allowStaffRequests: true, allowClientRequests: false, userCount: 3 }]
    mocks.updateMutation.mutate.mockReset()
  })
  afterEach(() => cleanup())

  it('shows the request toggles and the number of DR users', () => {
    renderListPage()

    expect(screen.getByRole('columnheader', { name: /Staff Requests/ })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Client Requests/ })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /DR Users/ })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: `Allow Staff requests for ${DR.name}` })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: `Allow Client requests for ${DR.name}` })).not.toBeChecked()
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('has an Add user button that opens the Disaster Response on the Users tab ready to add', async () => {
    const user = userEvent.setup()
    renderListPage()

    await user.click(screen.getByRole('button', { name: `Add user to ${DR.name}` }))

    expect(await screen.findByRole('tab', { name: 'Users', selected: true, hidden: true })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('User email')).toHaveFocus())
  })

  it('saves a toggle straight from the grid, keeping the other values', async () => {
    const user = userEvent.setup()
    renderListPage()

    await user.click(screen.getByRole('checkbox', { name: `Allow Client requests for ${DR.name}` }))

    expect(mocks.updateMutation.mutate).toHaveBeenCalledWith({
      id: DR.id,
      dto: { name: DR.name, drNumber: DR.drNumber, fiscalYear: DR.fiscalYear, status: DR.status, allowStaffRequests: true, allowClientRequests: true },
    })
  })
})

describe('Disaster Response details — DR user settings', () => {
  beforeEach(() => {
    mocks.disasterResponses = [DR]
  })
  afterEach(() => cleanup())

  it('has Staff and Client request toggles on the Details tab, both on by default', () => {
    renderDialog()
    expect(screen.getByRole('checkbox', { name: 'Allow Staff requests' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Allow Client requests' })).toBeChecked()
  })

  it('has a Users tab when editing', () => {
    renderDialog()
    expect(screen.getByRole('tab', { name: 'Users' })).toBeInTheDocument()
  })
})

describe('Disaster Response details — Hotels grid', () => {
  const rooms = { singleRoomCount: 10, doubleRoomCount: 5, adaRoomCount: 2, endDate: '2099-12-31' }
  const assigned = (single: number, double: number, ada: number) => ({ numberSingleRoomsAssigned: single, numberDoubleRoomsAssigned: double, numberAdaRoomsAssigned: ada })

  beforeEach(() => {
    mocks.hotels = [{ id: 1, name: 'Harbor Inn', city: 'Tampa', stateCode: 'FL' }]
    mocks.contracts = [
      makeContract({ id: 41, contractId: 101, version: 0, ...rooms, singleRoomCount: 99 }),
      makeContract({ id: 42, contractId: 101, version: 1, ...rooms }),
      makeContract({ id: 43, contractId: 102, ...rooms, status: 'Voided' }),
    ]
    mocks.lodgingRequests = [
      makeRequest({ id: 51, hotelId: 1, ...assigned(3, 1, 0) }),
      makeRequest({ id: 52, hotelId: 1, ...assigned(1, 0, 1) }),
      makeRequest({ id: 53, hotelId: 1, status: 'Cancelled', ...assigned(4, 4, 4) }),
      makeRequest({ id: 54, hotelId: 1, actionType: 'Extension', ...assigned(4, 4, 4) }),
      makeRequest({ id: 55, hotelId: 2, ...assigned(4, 4, 4) }),
    ]
    mocks.disasterResponses = [DR]
  })
  afterEach(() => cleanup())

  async function openHotelsTab() {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('tab', { name: 'Hotels (1)' }))
    return user
  }

  it('shows each contracted hotel with its available rooms by room type', async () => {
    const user = await openHotelsTab()
    await user.click(screen.getByRole('button', { name: /Export CSV/ }))

    // Latest non-voided version (10 / 5 / 2) less what the requests that take rooms have assigned (4 / 1 / 1).
    expect(mocks.downloadCsv).toHaveBeenLastCalledWith(
      'disaster-response-7-hotels.csv',
      ['Name', 'City', 'State', 'Available Single Rooms', 'Available Double Rooms', 'Available ADA Rooms'],
      [['Harbor Inn', 'Tampa', 'FL', expect.anything(), expect.anything(), expect.anything()]],
    )
    const [header, row] = screen.getAllByRole('row')
    // Each room column is headed on two lines, with Rooms on the second.
    const roomHeaders = within(header).getAllByRole('columnheader').slice(4)
    expect(roomHeaders.map((h) => h.querySelector('br')?.nextSibling?.textContent)).toEqual(['Rooms', 'Rooms', 'Rooms'])
    expect(within(row).getAllByRole('cell').slice(4).map((c) => c.textContent)).toEqual(['6', '4', '1'])
  })

  it('opens the hotel with a Go to button', async () => {
    const user = await openHotelsTab()

    await user.click(screen.getByRole('button', { name: 'Go to hotel Harbor Inn' }))

    expect(screen.getByTestId('pathname')).toHaveTextContent('/hotels')
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({
      editId: 1,
      disasterResponseId: DR.id,
      fromLabel: 'Disaster Response Winter Storm Relief',
    })
  })

  it('shows a message when no hotel is under contract', async () => {
    mocks.contracts = []
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('tab', { name: 'Hotels (0)' }))

    expect(screen.getByText('No Hotels are associated with this Disaster Response.')).toBeInTheDocument()
  })
})
