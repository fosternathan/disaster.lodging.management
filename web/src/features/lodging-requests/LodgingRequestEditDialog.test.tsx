import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { contracts, lodgingRequests } = vi.hoisted(() => ({
  contracts: { value: [] as unknown[] },
  lodgingRequests: { value: [] as unknown[] },
}))

vi.mock('../hotels/hotels.api', () => ({
  useHotels: () => ({ data: [{ id: 5, name: 'Hotel A', addressLine1: '1 Main St', city: 'Dallas', stateCode: 'TX', zipCode: '75001' }] }),
}))
vi.mock('../contracts/contracts.api', () => ({ useContracts: () => ({ data: contracts.value }) }))
vi.mock('./lodgingRequests.api', () => ({ useLodgingRequests: () => ({ data: lodgingRequests.value }) }))
vi.mock('../clients/clients.api', () => ({
  useClients: () => ({ data: [{ id: 1, firstName: 'Ken', lastName: 'Quintanilla', numberOfPeople: 2, numberOfVehicles: 0, numberOfPets: 0, petTypes: '', notes: '' }] }),
  useUpdateClient: () => ({ isPending: false, mutateAsync: vi.fn() }),
}))
vi.mock('./LodgingRequestGeneralForm', () => ({ LodgingRequestGeneralForm: () => null }))

import { LodgingRequestEditDialog } from './LodgingRequestEditDialog'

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
  const onSubmit = vi.fn()
  const user = userEvent.setup()
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter>
        <LodgingRequestEditDialog target={TARGET as never} open onOpenChange={vi.fn()} isSubmitting={false} onSubmit={onSubmit} />
      </MemoryRouter>
    </FluentProvider>,
  )
  return { user, onSubmit }
}

const roomsGrid = () => screen.getByRole('grid', { name: 'Room assignments' })
const assignedInput = (label: string) => screen.getByRole('textbox', { name: `${label} Rooms Assigned` }) as HTMLInputElement
const availableCell = (label: string) => within(roomsGrid()).getByRole('rowheader', { name: label }).parentElement!.querySelectorAll('[role="gridcell"]')[1]

afterEach(() => {
  cleanup()
  contracts.value = []
  lodgingRequests.value = []
})

describe('LodgingRequestEditDialog assigned rooms (opened from the Lodging Requests list)', () => {
  it('shows the room assignments as a grid with headers above the columns', () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    setup()

    const grid = roomsGrid()
    expect(within(grid).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Room Type', 'Assigned', 'Available'])
    expect(within(grid).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['ADA', 'Double', 'Single', 'Conference'])
  })

  it('keeps the assigned room counts read-only', () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    setup()

    expect(assignedInput('Single')).toHaveAttribute('readonly')
    expect(assignedInput('Single').value).toBe('3')
  })

  it('shows Available as total minus other requests minus this request', () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    setup()

    // 10 total - 4 (other request) - 3 (this request) = 3
    expect(availableCell('Single')).toHaveTextContent('3')
  })

  it('shows zero available when no contract is attached', () => {
    setup()

    expect(availableCell('Single')).toHaveTextContent('0')
  })

  it('submits the request unchanged', async () => {
    contracts.value = [CONTRACT]
    lodgingRequests.value = [OTHER_REQUEST]
    const { user, onSubmit } = setup()

    await user.click(screen.getByRole('button', { name: 'Submit' }))

    expect(onSubmit.mock.calls[0][0]).toMatchObject({ numberSingleRoomsAssigned: 3 })
  })
})

describe('LodgingRequestEditDialog requestor', () => {
  it('will not submit without a Requestor Email', () => {
    render(
      <FluentProvider theme={webLightTheme}>
        <MemoryRouter>
          <LodgingRequestEditDialog target={{ ...TARGET, requestorEmail: '' } as never} open onOpenChange={vi.fn()} isSubmitting={false} onSubmit={vi.fn()} />
        </MemoryRouter>
      </FluentProvider>,
    )

    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
  })
})
