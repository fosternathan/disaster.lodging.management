import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_HOTEL_FORM, HotelFormDialog } from './HotelFormDialog'

const auth = vi.hoisted(() => ({ isAdmin: true }))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: auth.isAdmin, canEdit: true }) }))
vi.mock('../lookups/lookups.api', () => ({
  useLookupCategory: () => ({ options: [], codes: [], labelFor: (c?: string | null) => c ?? '', optionsFor: () => [] }),
}))
vi.mock('../contracts/contracts.api', () => ({
  useContracts: () => ({
    data: [
      { id: 10, contractId: 42, version: 1, hotelId: 3, disasterResponseId: 7, startDate: '2026-11-01', endDate: '2026-11-05', status: 'Signed' },
      { id: 11, contractId: 99, version: 0, hotelId: 4, disasterResponseId: 8, startDate: '2026-12-01', endDate: '2026-12-05', status: 'Draft' },
    ],
  }),
}))
vi.mock('../lodging-requests/lodgingRequests.api', () => ({
  useLodgingRequests: () => ({
    data: [
      { id: 20, requestId: 'R-100', hotelId: 3, disasterResponseId: 7, requestDate: '2026-11-02', actionType: 'New', status: 'New' },
      { id: 21, requestId: 'R-200', hotelId: 4, disasterResponseId: 8, requestDate: '2026-11-03', actionType: 'New', status: 'New' },
    ],
  }),
}))
vi.mock('../disaster-responses/disasterResponses.api', () => ({
  useDisasterResponses: () => ({
    data: [
      { id: 7, drNumber: 123, fiscalYear: 27, name: 'Hurricane', status: 'Open' },
      { id: 8, drNumber: 124, fiscalYear: 27, name: 'Flood', status: 'Open' },
    ],
  }),
}))

afterEach(cleanup)

/** Shows the router state of whichever route it is rendered on, with a button to go back. */
function StateProbe({ label }: { label: string }) {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <div>
      <div data-testid={label}>{JSON.stringify(location.state)}</div>
      <button onClick={() => navigate(-1)}>Back</button>
    </div>
  )
}

function renderDialog() {
  render(
    <MemoryRouter initialEntries={['/hotels']}>
      <FluentProvider theme={webLightTheme}>
        <Routes>
          <Route
            path="/hotels"
            element={
              <>
                <HotelFormDialog
                  mode="edit"
                  open
                  onOpenChange={vi.fn()}
                  initialValue={{ ...EMPTY_HOTEL_FORM, name: 'Seaside Inn' }}
                  isSubmitting={false}
                  onSubmit={vi.fn()}
                  hotelId={3}
                />
                <StateProbe label="hotels-state" />
              </>
            }
          />
          <Route path="/contracts" element={<StateProbe label="contracts-state" />} />
          <Route path="/lodging-requests" element={<StateProbe label="lodging-requests-state" />} />
          <Route path="/disaster-responses" element={<StateProbe label="disaster-responses-state" />} />
        </Routes>
      </FluentProvider>
    </MemoryRouter>,
  )
}

describe('HotelFormDialog related-record tabs', () => {
  it('shows only this hotel\'s contracts, disaster responses and lodging requests, with counts', async () => {
    const user = userEvent.setup()
    renderDialog()

    expect(screen.getByRole('tab', { name: 'Contracts (1)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Disaster Responses (1)' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Lodging Requests (1)' })).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Contracts/ }))
    expect(screen.getByText('42-1')).toBeInTheDocument()
    expect(screen.queryByText('99-0')).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Disaster Responses/ }))
    expect(screen.getByText('123-27 Hurricane')).toBeInTheDocument()
    expect(screen.queryByText(/Flood/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Lodging Requests/ }))
    expect(screen.getByText('R-100')).toBeInTheDocument()
    expect(screen.queryByText('R-200')).not.toBeInTheDocument()
  })

  it('opens the contract with a Hotel breadcrumb, from the Go to button, and Back returns to the hotel on that tab', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('tab', { name: /Contracts/ }))

    await user.click(screen.getByRole('button', { name: 'Go to Contract 42-1' }))
    expect(JSON.parse(screen.getByTestId('contracts-state').textContent!)).toEqual({
      editId: 10, disasterResponseId: 7, fromLabel: 'Hotel Seaside Inn',
    })

    await user.click(screen.getByRole('button', { name: 'Back', hidden: true }))
    expect(JSON.parse(screen.getByTestId('hotels-state').textContent!)).toMatchObject({ editId: 3, tab: 'contracts' })
  })

  it('opens a lodging request with a Hotel breadcrumb', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('tab', { name: /Lodging Requests/ }))

    await user.click(screen.getByRole('button', { name: 'Go to Lodging Request R-100' }))
    expect(JSON.parse(screen.getByTestId('lodging-requests-state').textContent!)).toEqual({
      editId: 20, disasterResponseId: 7, fromLabel: 'Hotel Seaside Inn',
    })
    await user.click(screen.getByRole('button', { name: 'Back', hidden: true }))
    expect(JSON.parse(screen.getByTestId('hotels-state').textContent!)).toMatchObject({ editId: 3, tab: 'lodgingRequests' })
  })

  it('opens a disaster response with a Hotel breadcrumb for admins', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('tab', { name: /Disaster Responses/ }))

    await user.click(screen.getByRole('button', { name: 'Go to Disaster Response 123-27 Hurricane' }))
    expect(JSON.parse(screen.getByTestId('disaster-responses-state').textContent!)).toEqual({
      editId: 7, fromLabel: 'Hotel Seaside Inn',
    })
  })

  it('shows disaster responses as plain text for non-admins (their screen is Admin-only)', async () => {
    auth.isAdmin = false
    const user = userEvent.setup()
    renderDialog()
    await user.click(screen.getByRole('tab', { name: /Disaster Responses/ }))

    expect(screen.getByText('123-27 Hurricane')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Go to Disaster Response/ })).not.toBeInTheDocument()
    auth.isAdmin = true
  })
})
