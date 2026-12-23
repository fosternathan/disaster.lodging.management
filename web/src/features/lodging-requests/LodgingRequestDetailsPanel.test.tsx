import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { contracts, lodgingRequests, mutations } = vi.hoisted(() => ({
  contracts: { value: [] as unknown[] },
  lodgingRequests: { value: [] as unknown[] },
  mutations: { updateRequest: vi.fn(), updateClient: vi.fn() },
}))

vi.mock('../hotels/hotels.api', () => ({
  useHotels: () => ({ data: [{ id: 5, name: 'Hotel A', addressLine1: '1 Main St', city: 'Dallas', stateCode: 'TX', zipCode: '75001' }] }),
}))
vi.mock('../contracts/contracts.api', () => ({ useContracts: () => ({ data: contracts.value }) }))
vi.mock('../clients/clients.api', () => ({
  useClients: () => ({ data: [{ id: 1, firstName: 'Ken', lastName: 'Quintanilla', numberOfPeople: 2, numberOfVehicles: 0, numberOfPets: 0, petTypes: '', notes: '' }] }),
  useUpdateClient: () => ({ isPending: false, mutateAsync: mutations.updateClient }),
}))
vi.mock('../lookups/lookups.api', () => ({ useLookupCategory: () => ({ labelFor: (v: string) => v }) }))
vi.mock('./lodgingRequests.api', () => ({
  useLodgingRequests: () => ({ data: lodgingRequests.value }),
  useUpdateLodgingRequest: () => ({ isPending: false, mutateAsync: mutations.updateRequest }),
}))

import { LodgingRequestDetailsPanel } from './LodgingRequestDetailsPanel'

const TARGET = {
  id: 100,
  requestId: '646-27-0001',
  requestorEmail: 'ken@example.org',
  requestDate: '2026-11-01',
  status: 'New',
  notes: '',
  hotelId: null,
  contractId: 1,
  numberSingleRoomsAssigned: 3,
  numberDoubleRoomsAssigned: 0,
  numberAdaRoomsAssigned: 0,
  numberConferenceRoomsAssigned: 0,
  numberOfPeople: 2,
  needsAdaRoom: false,
  lengthOfStayDays: 3,
  staffRoomsNeeded: 0,
  staffAdaRoomsNeeded: 0,
  actionType: 'New',
  clientId: 1,
  clientDisplayName: 'Quintanilla, Ken',
  disasterResponseId: 7,
  staffRequestNumber: null,
  includeOnReservationReport: true,
  numberOfRooms: 3,
  rowVersion: 'AAA=',
  createdBy: 'tester',
  createdAtUtc: '2026-11-01T00:00:00Z',
  modifiedBy: 'tester',
  modifiedAtUtc: '2026-11-01T00:00:00Z',
}

const CONTRACT = {
  id: 1,
  contractId: 'C-1',
  hotelId: 5,
  startDate: '2026-12-01',
  endDate: '2026-12-31',
  availability: 'Available',
  singleRoomCount: 10,
  doubleRoomCount: 4,
  adaRoomCount: 2,
  conferenceRoomCount: 0,
  lodgingRequestIds: [100],
  amendments: [],
}

const OTHER_REQUEST = { id: 200, contractId: 1, numberSingleRoomsAssigned: 4, numberDoubleRoomsAssigned: 0, numberAdaRoomsAssigned: 0, numberConferenceRoomsAssigned: 0 }

function setup() {
  const onClose = vi.fn()
  const user = userEvent.setup()
  render(
    <FluentProvider theme={webLightTheme}>
      <LodgingRequestDetailsPanel target={TARGET as never} onClose={onClose} />
    </FluentProvider>,
  )
  return { user, onClose }
}

const roomsGrid = () => screen.getByRole('grid', { name: 'Room assignments' })
const assignedInput = (label: string) => screen.getByRole('textbox', { name: `${label} Rooms Assigned` }) as HTMLInputElement
const availableCell = (label: string) => within(roomsGrid()).getByRole('rowheader', { name: label }).parentElement!.querySelectorAll('[role="gridcell"]')[1]
const saveButton = () => screen.getByRole('button', { name: 'Save' })

afterEach(() => {
  cleanup()
  contracts.value = []
  lodgingRequests.value = []
  mutations.updateRequest.mockReset()
  mutations.updateClient.mockReset()
})

describe('LodgingRequestDetailsPanel assigned rooms (opened from a Contract)', () => {
  it('shows the room assignments as a grid with headers above the columns', () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    setup()
    // Hotel tab section is always visible below the General content
    expect(within(roomsGrid()).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Room Type', 'Assigned', 'Available'])
    expect(within(roomsGrid()).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['ADA', 'Double', 'Single', 'Conference'])
  })

  it('shows the read-only request details as data rather than input controls', () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    setup()

    expect(screen.getByText('Request Id')).toBeInTheDocument()
    expect(screen.getByText('646-27-0001')).toBeInTheDocument()
    expect(document.querySelectorAll('input[readonly]')).toHaveLength(0)
  })

  it('makes the assigned room counts editable', () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    setup()

    expect(assignedInput('Single')).not.toHaveAttribute('readonly')
    expect(assignedInput('Single').value).toBe('3')
  })

  it('recalculates Available as the assigned count is typed', async () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    const { user } = setup()

    expect(availableCell('Single')).toHaveTextContent('3')
    await user.clear(assignedInput('Single'))
    await user.type(assignedInput('Single'), '5')

    // 10 - 4 - 5 = 1
    expect(availableCell('Single')).toHaveTextContent('1')
  })

  it('keeps Save disabled until a room count changes, then saves the request and closes', async () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    mutations.updateRequest.mockResolvedValue({})
    const { user, onClose } = setup()

    expect(saveButton()).toBeDisabled()

    await user.clear(assignedInput('Single'))
    await user.type(assignedInput('Single'), '2')
    expect(saveButton()).toBeEnabled()
    await user.click(saveButton())

    expect(mutations.updateRequest).toHaveBeenCalledWith({
      id: 100,
      dto: expect.objectContaining({ numberSingleRoomsAssigned: 2, rowVersion: 'AAA=' }),
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('will not assign more rooms than are free on the contract (total minus other requests)', async () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    mutations.updateRequest.mockResolvedValue({})
    const { user, onClose } = setup()

    // Single: 10 on the contract - 4 used by the other request = at most 6 for this request
    await user.clear(assignedInput('Single'))
    await user.type(assignedInput('Single'), '9')
    expect(assignedInput('Single').value).toBe('6')
    expect(availableCell('Single')).toHaveTextContent('0')

    await user.click(saveButton())
    expect(mutations.updateRequest).toHaveBeenCalledWith({
      id: 100,
      dto: expect.objectContaining({ numberSingleRoomsAssigned: 6 }),
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('caps each room type on its own, e.g. ADA at the contract total when no other request uses them', async () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    const { user } = setup()

    // ADA: contract has 2 and nothing else uses them, so the most is 2
    await user.clear(assignedInput('ADA'))
    await user.type(assignedInput('ADA'), '5')
    expect(assignedInput('ADA').value).toBe('2')
  })

  it('assigns nothing when no hotel is attached to the contract', async () => {
    const { user } = setup()

    await user.clear(assignedInput('Single'))
    await user.type(assignedInput('Single'), '2')
    expect(assignedInput('Single').value).toBe('0')
  })

  it('shows zero available when no hotel is attached to the contract', () => {
    setup()

    expect(availableCell('Single')).toHaveTextContent('0')
  })
})
