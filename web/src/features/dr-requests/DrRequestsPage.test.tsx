import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DrDisasterResponse, DrRequest } from './drRequests.api'

const mocks = vi.hoisted(() => ({
  requests: [] as unknown[],
  disasterResponses: [] as unknown[],
  submit: { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false, error: null as unknown },
}))

vi.mock('./drRequests.api', async (orig) => ({
  ...(await orig<typeof import('./drRequests.api')>()),
  useDrRequests: () => ({ data: mocks.requests, isLoading: false, isError: false }),
  useDrDisasterResponses: () => ({ data: mocks.disasterResponses }),
  useDrClients: () => ({ data: [{ id: 5, firstName: 'Alex', lastName: 'Smith' }] }),
  useSubmitDrRequest: () => mocks.submit,
}))
vi.mock('../welcome/WelcomeMessage', () => ({ WelcomeMessage: () => <div>DR welcome</div> }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { displayName: 'Pat Submitter', role: 'DrUser' }, isAdmin: false, canEdit: false }) }))

import { DrRequestsPage } from './DrRequestsPage'

const DR = (over: Partial<DrDisasterResponse> = {}): DrDisasterResponse =>
  ({ id: 7, droNumber: '123-26', name: 'Storm', allowStaffRequests: true, allowClientRequests: true, ...over })

const REQUEST: DrRequest = {
  id: 1, requestId: '123-26C-Smith-01', disasterResponseId: 7, disasterResponseName: '123-26 — Storm', isStaff: false,
  clientName: 'Smith, Alex', actionType: 'Extension', status: 'InProgress', requestDate: '2026-11-20', numberOfRooms: 1,
  needsAdaRoom: false, lengthOfStayDays: 0, notes: 'Needs a late check-out', hotelName: 'Hilton', submittedBy: 'colleague@example.org',
  submittedAtUtc: '2026-11-12T12:00:00Z',
  intake: { submitterName: 'Colleague', submitterPhone: null, currentLocation: 'Tampa', currentRoomNumber: '12', extensionDays: 14 } as DrRequest['intake'],
}

function renderPage() {
  return render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter><DrRequestsPage /></MemoryRouter>
    </FluentProvider>,
  )
}

describe('DR user Lodging Requests page', () => {
  beforeEach(() => {
    mocks.requests = [REQUEST]
    mocks.disasterResponses = [DR()]
    mocks.submit.mutate.mockReset()
  })
  afterEach(() => cleanup())

  it('lists every submission in the shared grid with its toolbar and status', () => {
    renderPage()
    expect(screen.getByText('DR welcome')).toBeInTheDocument()
    expect(screen.getByText('123-26C-Smith-01')).toBeInTheDocument()
    expect(screen.getByText('In Progress')).toBeInTheDocument()
    expect(screen.getByText('Hilton')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox')).toHaveDisplayValue(/columns shown/)
  })

  it('lists the latest Effective Date first', () => {
    mocks.requests = [
      { ...REQUEST, id: 2, requestId: 'OLDER', requestDate: '2026-11-01', submittedAtUtc: '2026-11-25T12:00:00Z' },
      REQUEST,
    ]
    renderPage()
    const [, first, second] = screen.getAllByRole('row')
    expect(first).toHaveTextContent('123-26C-Smith-01')
    expect(second).toHaveTextContent('OLDER')
  })

  it('offers no way to edit or delete a request, only to view it read-only', async () => {
    const user = userEvent.setup()
    renderPage()
    expect(screen.queryByRole('button', { name: /edit|delete|save/i })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'View 123-26C-Smith-01' }))

    expect(await screen.findByText('Needs a late check-out')).toBeInTheDocument()
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(within(dialog).getByText('Colleague')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: /edit|delete|save|submit/i, hidden: true })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Close', hidden: true })).toBeInTheDocument()
  })

  it('tells a user with no Disaster Response that they need to be assigned, and disables New Request', () => {
    mocks.disasterResponses = []
    renderPage()
    expect(screen.getByText(/not assigned to any open Disaster Response/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /New Request/ })).toBeDisabled()
  })

  it('disables New Request when no assigned DR accepts any request kind', () => {
    mocks.disasterResponses = [DR({ allowStaffRequests: false, allowClientRequests: false })]
    renderPage()
    expect(screen.getByRole('button', { name: /New Request/ })).toBeDisabled()
  })

  it('walks the request form as a wizard, blocking Next until the step is complete', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /New Request/ }))

    expect(await screen.findByText('New Lodging Request')).toBeInTheDocument()
    expect(screen.getByText('What is this request for?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit request', hidden: true })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Back', hidden: true })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    expect(screen.getByText(/Please complete: Disaster Response\./)).toBeInTheDocument()
    expect(screen.getByText('What is this request for?')).toBeInTheDocument()

    await user.click(screen.getByPlaceholderText('Select your Disaster Response'))
    await user.click(await screen.findByRole('option', { name: '123-26 — Storm', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))

    expect(await screen.findByText('Which client is this for?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    expect(screen.getByText(/Please complete: Head of Household\./)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back', hidden: true }))
    expect(screen.getByText('What is this request for?')).toBeInTheDocument()
  })

  it('keeps an incomplete staff request from reaching the review step', async () => {
    const user = userEvent.setup()
    mocks.disasterResponses = [DR({ allowStaffRequests: true, allowClientRequests: false })]
    renderPage()
    await user.click(screen.getByRole('button', { name: /New Request/ }))
    await user.click(await screen.findByLabelText('Staff / responders', { selector: 'input' }))
    await user.click(screen.getByPlaceholderText('Select your Disaster Response'))
    await user.click(await screen.findByRole('option', { name: '123-26 — Storm', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.type(await screen.findByLabelText(/Responder name/), 'Jo Responder')
    await user.type(screen.getByLabelText(/Group \/ Activity/), 'MC/SH')
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    expect(screen.getByText(/Please complete: New Work Location, New Lodging Start Date, Night shift, Air travel\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit request', hidden: true })).not.toBeInTheDocument()
  })

  it('fills in the length of stay from the lodging end date and submits it', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: /New Request/ }))
    await user.click(await screen.findByPlaceholderText('Select your Disaster Response'))
    await user.click(await screen.findByRole('option', { name: '123-26 — Storm', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.click(await screen.findByPlaceholderText('Select a client or add a new one'))
    await user.click(await screen.findByRole('option', { name: 'Smith, Alex', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))

    await user.type(await screen.findByLabelText(/Where should the client be housed/), 'Tampa')
    fireEvent.change(screen.getByLabelText(/Lodging start date/), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText(/Lodging end date/), { target: { value: '2026-12-06' } })
    expect(screen.getByLabelText(/Length of stay/)).toHaveValue(5)

    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    expect(screen.getByText('2026-12-06')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Submit request', hidden: true }))
    expect(mocks.submit.mutate).toHaveBeenCalledWith(expect.objectContaining({ requestDate: '2026-12-01', lengthOfStayDays: 5 }), expect.anything())
  })

  it('submits the conference rooms asked for on a staff request', async () => {
    const user = userEvent.setup()
    mocks.disasterResponses = [DR({ allowClientRequests: false })]
    renderPage()
    await user.click(screen.getByRole('button', { name: /New Request/ }))
    await user.click(await screen.findByLabelText('Staff / responders', { selector: 'input' }))
    await user.click(screen.getByPlaceholderText('Select your Disaster Response'))
    await user.click(await screen.findByRole('option', { name: '123-26 — Storm', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.type(await screen.findByLabelText(/Responder name/), 'Jo Responder')
    await user.type(screen.getByLabelText(/Group \/ Activity/), 'MC/SH')
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.type(await screen.findByLabelText(/New Work Location/), 'Tampa')
    fireEvent.change(screen.getByLabelText(/New Lodging Start Date/), { target: { value: '2026-12-10' } })
    fireEvent.change(screen.getByLabelText(/Number of conference rooms/), { target: { value: '2' } })
    for (const no of screen.getAllByLabelText('No', { selector: 'input' })) await user.click(no)
    await user.click(screen.getByRole('button', { name: 'Next', hidden: true }))
    await user.click(screen.getByRole('button', { name: 'Submit request', hidden: true }))
    expect(mocks.submit.mutate).toHaveBeenCalledWith(expect.objectContaining({ isStaff: true, staffConferenceRoomsNeeded: 2 }), expect.anything())
  })

  it('only offers Disaster Responses that accept the chosen kind of request', async () => {
    const user = userEvent.setup()
    mocks.disasterResponses = [DR({ id: 1, droNumber: '1-26', name: 'ClientsOnly', allowStaffRequests: false }), DR({ id: 2, droNumber: '2-26', name: 'StaffOnly', allowClientRequests: false })]
    renderPage()
    await user.click(screen.getByRole('button', { name: /New Request/ }))

    await user.click((await screen.findByPlaceholderText('Select your Disaster Response')))
    expect(await screen.findByText('1-26 — ClientsOnly')).toBeInTheDocument()
    expect(screen.queryByText('2-26 — StaffOnly')).not.toBeInTheDocument()
  })
})
