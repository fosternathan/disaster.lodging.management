import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Report } from '../../api/types'

const mocks = vi.hoisted(() => {
  const state = { error: false, refetch: vi.fn() }
  const fake = (data: unknown) => () => ({ data, isLoading: false, isError: state.error, isFetching: false, dataUpdatedAt: 0, refetch: state.refetch })
  const contract = (id: number, contractId: number, drId: number, hotelId: number) => ({
    id, contractId, version: 0, disasterResponseId: drId, hotelId, hotelName: hotelId === 3 ? 'Seaside Inn' : 'Harbor Hotel', status: 'Executed', startDate: '2020-01-01', endDate: '2020-01-11',
    singleRoomCount: 5, doubleRoomCount: 0, adaRoomCount: 0, conferenceRoomCount: 0, singleRoomRate: 100, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0, dailyTaxRate: 10, dailyPetFee: 0, dailyParkingFee: 0,
  })
  const request = (id: number, drId: number, clientId: number, hotelId: number, contractId: number) => ({
    id, requestId: `R-${id}`, disasterResponseId: drId, clientId, hotelId, contractId, status: 'Completed', actionType: 'New', requestDate: '2020-01-01',
    numberSingleRoomsAssigned: 2, numberDoubleRoomsAssigned: 0, numberAdaRoomsAssigned: 0, numberConferenceRoomsAssigned: 0,
  })
  const client = (id: number, drId: number, firstName: string) => ({
    id, disasterResponseId: drId, firstName, lastName: 'Smith', status: 'CheckedIn', checkInDate: '2020-01-02', checkOutDate: null, roomNumber: '10', numberOfPeople: 2, numberOfPets: 0, initialLodgingRequestId: `R-${id}`,
  })
  return { state, fake, contract, request, client }
})

vi.mock('../contracts/contracts.api', () => ({ useContracts: mocks.fake([mocks.contract(10, 1, 7, 3), mocks.contract(11, 2, 8, 4)]) }))
vi.mock('../lodging-requests/lodgingRequests.api', () => ({ useLodgingRequests: mocks.fake([mocks.request(1, 7, 1, 3, 10), mocks.request(2, 8, 2, 4, 11)]) }))
vi.mock('../clients/clients.api', () => ({ useClients: mocks.fake([mocks.client(1, 7, 'Alex'), mocks.client(2, 8, 'Beth')]) }))
vi.mock('../hotels/hotels.api', () => ({ useHotels: mocks.fake([{ id: 3, name: 'Seaside Inn', city: 'Tampa' }, { id: 4, name: 'Harbor Hotel', city: 'Miami' }]) }))
vi.mock('../disaster-responses/disasterResponses.api', () => ({
  useDisasterResponses: mocks.fake([{ id: 7, name: 'Winter Storm', droNumber: '789-25' }, { id: 8, name: 'Flood', droNumber: '790-25' }]),
}))

import { NcsClientInformationView, NcsSiteSummaryView, NcsSitesView } from './NcsReports'

const REPORT: Report = { id: 21, displayName: 'NCS', embedUrl: 'https://example.com/pbi', icon: 'DataBar', adminOnly: false, showOnHome: true, showInNav: true, sortOrder: 3, builtInReport: 'NcsSites', showPowerBiButton: true }

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>
}
const renderView = (View: typeof NcsSitesView, report: Report = REPORT) => {
  const user = userEvent.setup()
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={['/reports/21']}>
        <Routes>
          <Route path="/reports/21" element={<View report={report} />} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </FluentProvider>,
  )
  return user
}

beforeEach(() => {
  mocks.state.error = false
  mocks.state.refetch.mockReset()
})
afterEach(cleanup)

const headers = () => screen.getAllByRole('columnheader').map((h) => h.textContent ?? '')

describe('NCS Site Summary', () => {
  it('has the Power BI columns, a row per site and summary cards', () => {
    renderView(NcsSiteSummaryView)
    for (const name of ['DRO/NCS Site Name', 'Contracted Rms', '# Rooms: Today', 'Cost: Today', '# Clients: To-Date', '# Rooms: To-Date', 'Cost: Contract Total', '# Clients: Today']) {
      expect(headers().some((h) => h.includes(name))).toBe(true)
    }
    expect(screen.getByText('Seaside Inn')).toBeInTheDocument()
    expect(screen.getByText('Harbor Hotel')).toBeInTheDocument()
    expect(screen.getByText('Contracted rooms').nextSibling).toHaveTextContent('10')
  })

  it('has a Report Date that moves "today" and a Disaster Response slicer', async () => {
    const user = renderView(NcsSiteSummaryView)
    expect(screen.getByLabelText('Report Date')).toHaveAttribute('type', 'date')
    // The 2020 contracts are over by today, so nobody is in house...
    expect(screen.getByText('Rooms today').nextSibling).toHaveTextContent('0')
    // ...but on a date inside them both clients are (2 rooms each).
    fireEvent.change(screen.getByLabelText('Report Date'), { target: { value: '2020-01-05' } })
    expect(screen.getByText('Rooms today').nextSibling).toHaveTextContent('4')

    await user.click(screen.getByRole('combobox', { name: 'Disaster Response' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: '790-25 Flood' }))
    expect(screen.queryByText('Seaside Inn')).not.toBeInTheDocument()
    expect(screen.getByText('Rooms today').nextSibling).toHaveTextContent('2')
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Seaside Inn')).toBeInTheDocument()
  })
})

describe('NCS Sites', () => {
  it('has the availability and contact columns and no Report Date', () => {
    renderView(NcsSitesView)
    for (const name of ['# Contracted Single Rooms', '# Assigned Single Rooms', '# Available Single Rooms', 'Avg. Rate (Per Night)', 'Contact Email', 'Address 1', 'Phone Number', 'Zip', 'State', 'City']) {
      expect(headers().some((h) => h.includes(name))).toBe(true)
    }
    expect(screen.queryByLabelText('Report Date')).not.toBeInTheDocument()
    expect(screen.getByText('Tampa')).toBeInTheDocument()
  })
})

describe('NCS Client Information', () => {
  it('has one row per client with the Power BI columns', () => {
    renderView(NcsClientInformationView)
    for (const name of ['Head of Household/DRO', 'Total People Checked In', 'Pets?', 'NCS Site Name', 'Room #', 'Total Cost To Date', "Today's Occupied Room Cost", 'LMT Request #', 'Overnight Stays', 'Total # of Room Nights Paid For']) {
      expect(headers().some((h) => h.includes(name))).toBe(true)
    }
    expect(screen.getByText('Alex Smith')).toBeInTheDocument()
    expect(screen.getByText('Beth Smith')).toBeInTheDocument()
    const columns = screen.getAllByRole('combobox').find((c) => /columns shown/.test((c as HTMLInputElement).value))
    expect(columns).toHaveDisplayValue('20 of 20 columns shown')
  })
})

describe('shared behaviour', () => {
  it('shows the Power BI button only when there is an embed and it is on', async () => {
    const user = renderView(NcsSitesView)
    await user.click(screen.getByRole('button', { name: 'Power BI' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/reports/21/powerbi')
    cleanup()
    renderView(NcsSitesView, { ...REPORT, showPowerBiButton: false })
    expect(screen.queryByRole('button', { name: 'Power BI' })).not.toBeInTheDocument()
    cleanup()
    renderView(NcsSitesView, { ...REPORT, embedUrl: '' })
    expect(screen.queryByRole('button', { name: 'Power BI' })).not.toBeInTheDocument()
  })

  it('refreshes all five data sets and shows an error when loading fails', async () => {
    const user = renderView(NcsSitesView)
    await user.click(screen.getByRole('button', { name: /Refresh/ }))
    expect(mocks.state.refetch).toHaveBeenCalledTimes(5)
    cleanup()
    mocks.state.error = true
    renderView(NcsSitesView)
    expect(screen.getByText(/Couldn't load the report data/)).toBeInTheDocument()
  })
})
