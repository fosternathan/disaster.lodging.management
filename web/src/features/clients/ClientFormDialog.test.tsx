import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClientFormDialog, EMPTY_CLIENT_FORM, submissionValue } from './ClientFormDialog'
import type { UpsertClient } from '../../api/types'

vi.mock('../disaster-responses/disasterResponses.api', () => ({
  useDisasterResponses: () => ({ data: [{ id: 1, droNumber: 'DR1', name: 'Flood', status: 'Open' }] }),
}))
const requests = vi.hoisted(() => ({ data: [] as unknown[] }))
vi.mock('../lodging-requests/lodgingRequests.api', () => ({ useLodgingRequests: () => ({ data: requests.data }) }))
vi.mock('../contracts/contracts.api', () => ({ useContracts: () => ({ data: [] }) }))
vi.mock('../hotels/hotels.api', () => ({ useHotels: () => ({ data: [] }) }))
vi.mock('./clients.api', () => ({ useClientRoomHistory: () => ({ data: [{}, {}], isLoading: false, isError: false }) }))

afterEach(cleanup)

function renderDialog(mode: 'create' | 'edit', initialValue: Partial<UpsertClient> = {}, onSubmit = vi.fn()) {
  render(
    <MemoryRouter><FluentProvider theme={webLightTheme}>
      <ClientFormDialog
        mode={mode}
        open
        onOpenChange={vi.fn()}
        initialValue={{ ...EMPTY_CLIENT_FORM, disasterResponseId: 1, firstName: 'A', lastName: 'B', ...initialValue }}
        isSubmitting={false}
        onSubmit={onSubmit}
      />
    </FluentProvider></MemoryRouter>,
  )
  return onSubmit
}

describe('ClientFormDialog live validation', () => {
  it('shows a required error on First Name as soon as it is cleared, and clears it when typed again', async () => {
    const user = userEvent.setup()
    renderDialog('create')
    const first = screen.getByRole('textbox', { name: /First Name/ })
    expect(first).not.toHaveAttribute('aria-invalid', 'true')

    await user.clear(first)
    expect(screen.getByText('Enter a first name.')).toBeInTheDocument()

    await user.type(first, 'Ken')
    expect(screen.queryByText('Enter a first name.')).not.toBeInTheDocument()
  })

  it('does not flag an untouched blank field on a new form', () => {
    renderDialog('create', { firstName: '' })
    expect(screen.queryByText('Enter a first name.')).not.toBeInTheDocument()
  })
})

describe('ClientFormDialog', () => {
  it('hides check-in, check-out and lockout fields when creating', () => {
    renderDialog('create')
    expect(screen.queryByText('Check-In Date')).not.toBeInTheDocument()
    expect(screen.queryByText('Lockout Date')).not.toBeInTheDocument()
    expect(screen.queryByText('Room #')).not.toBeInTheDocument()
  })

  it('shows check-in, check-out and lockout fields when editing', () => {
    renderDialog('edit')
    expect(screen.getByText('Check-In Date')).toBeInTheDocument()
    expect(screen.getByText('Lockout Reason')).toBeInTheDocument()
    expect(screen.getByText('Room #')).toBeInTheDocument()
  })

  it('disables pet types when the number of pets is 0', () => {
    renderDialog('create', { numberOfPets: 0 })
    expect(screen.getByLabelText('Dog')).toBeDisabled()
  })

  it('enables pet types when there are pets, and requires the Other pet to be entered', async () => {
    const user = userEvent.setup()
    const onSubmit = renderDialog('create', { numberOfPets: 1 })
    await user.click(screen.getByLabelText('Other'))
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
    await user.type(screen.getByPlaceholderText(/Describe the pet/), 'Rabbit')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ petTypes: '3', otherPetType: 'Rabbit' }))
  })

  it('requires a note when the Client needs an ADA room', async () => {
    const user = userEvent.setup()
    renderDialog('create', { numberOfPets: 0 })
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
    await user.click(screen.getByLabelText('Needs ADA room'))
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled()
    expect(screen.getByText(/A note is required/)).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Notes' }), 'Wheelchair user')
    expect(screen.getByRole('button', { name: 'Create' })).toBeEnabled()
  })

  it('treats legacy pet type names as the matching lookup and stores ids when saved', async () => {
    const user = userEvent.setup()
    const onSubmit = renderDialog('create', { numberOfPets: 1, petTypes: 'Dog' })
    expect(screen.getByLabelText('Dog')).toBeChecked()
    await user.click(screen.getByLabelText('Cat'))
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ petTypes: '1, 2' }))
  })

  it('shows the Room Number History tab only when editing', () => {
    renderDialog('create')
    expect(screen.queryByRole('tab', { name: 'Room Number History' })).not.toBeInTheDocument()
    cleanup()
    render(
      <MemoryRouter>
        <FluentProvider theme={webLightTheme}>
          <ClientFormDialog mode="edit" open onOpenChange={vi.fn()} initialValue={{ ...EMPTY_CLIENT_FORM, disasterResponseId: 1, firstName: 'A', lastName: 'B' }} isSubmitting={false} onSubmit={vi.fn()} clientId={5} />
        </FluentProvider>
      </MemoryRouter>,
    )
    expect(screen.getByRole('tab', { name: 'Room Number History (2)' })).toBeInTheDocument()
  })

  it('renders Notes as a rich text editor', () => {
    renderDialog('create')
    expect(screen.getByRole('textbox', { name: 'Notes' })).toBeInTheDocument()
  })

  it('opens a Lodging Request from its tab with a Client breadcrumb, and Back returns to that tab', async () => {
    cleanup()
    requests.data = [{ id: 30, requestId: 'R-1', clientId: 5, actionType: 'New', status: 'New', hotelName: 'Seaside Inn', requestDate: '2026-11-01' }]
    function Probe() { const l = useLocation(); return <div data-testid="state">{JSON.stringify(l.state)}</div> }
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/clients']}>
        <FluentProvider theme={webLightTheme}>
          <Routes>
            <Route path="/clients" element={<><Probe /><ClientFormDialog mode="edit" open onOpenChange={vi.fn()} initialValue={{ ...EMPTY_CLIENT_FORM, disasterResponseId: 1, firstName: 'Alex', lastName: 'Smith' }} isSubmitting={false} onSubmit={vi.fn()} clientId={5} /></>} />
            <Route path="/lodging-requests" element={<Probe />} />
          </Routes>
        </FluentProvider>
      </MemoryRouter>,
    )
    await user.click(screen.getByRole('tab', { name: /^Lodging Requests/ }))
    await user.click(screen.getByRole('button', { name: 'Go to R-1' }))

    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({ editId: 30, fromLabel: 'Client Smith, Alex' })
    requests.data = []
  })
})

describe('submissionValue', () => {
  it('drops disabled check-out and lockout values when there is no check-in date', () => {
    const form = { ...EMPTY_CLIENT_FORM, checkInDate: null, checkOutDate: '2026-11-05', lockoutDate: '2026-11-02', lockoutReason: 'x' }
    expect(submissionValue(form)).toMatchObject({ checkOutDate: null, lockoutDate: null, lockoutReason: '' })
  })

  it('keeps lockout values when a check-in date exists', () => {
    const form = { ...EMPTY_CLIENT_FORM, checkInDate: '2026-11-01', lockoutDate: '2026-11-02', lockoutReason: 'x' }
    expect(submissionValue(form)).toEqual(form)
  })
})
