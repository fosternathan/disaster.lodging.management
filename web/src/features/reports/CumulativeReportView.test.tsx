import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Report } from '../../api/types'

const mocks = vi.hoisted(() => ({ contracts: [] as unknown[], state: { isLoading: false, isError: false }, refetch: vi.fn() }))

vi.mock('../contracts/contracts.api', () => ({
  useContracts: () => ({ data: mocks.contracts, ...mocks.state, isFetching: false, dataUpdatedAt: 0, refetch: mocks.refetch }),
}))
vi.mock('../disaster-responses/disasterResponses.api', () => ({
  useDisasterResponses: () => ({
    data: [
      { id: 7, name: 'Winter Storm', droNumber: '789-25' },
      { id: 8, name: 'Flood', droNumber: '790-25' },
    ],
    isLoading: false,
    isError: false,
    refetch: mocks.refetch,
  }),
}))
vi.mock('../hotels/hotels.api', () => ({ useHotels: () => ({ data: [], refetch: mocks.refetch }) }))

import { CumulativeReportView } from './CumulativeReportView'

const base = {
  version: 0, hotelId: 3, status: 'Executed', startDate: '2026-11-01', endDate: '2026-11-11',
  singleRoomCount: 5, doubleRoomCount: 3, adaRoomCount: 1, conferenceRoomCount: 0, singleRoomRate: 90, doubleRoomRate: 110, adaRoomRate: 100, conferenceRoomRate: 0,
  dailyTaxRate: 8, dailyPetFee: 20, dailyParkingFee: 10,
}
const REPORT: Report = { id: 12, displayName: 'Rapid Response Reservation Cumulative', embedUrl: 'https://example.com/pbi', icon: 'Calendar', adminOnly: false, showOnHome: true, showInNav: true, sortOrder: 2, builtInReport: 'Cumulative', showPowerBiButton: true }

function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>
}
const renderView = (report: Report = REPORT) => {
  const user = userEvent.setup()
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={['/reports/12']}>
        <Routes>
          <Route path="/reports/12" element={<CumulativeReportView report={report} />} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </FluentProvider>,
  )
  return user
}

beforeEach(() => {
  mocks.contracts = [
    { ...base, id: 1, contractId: 1, disasterResponseId: 7, hotelName: 'Seaside Inn' },
    { ...base, id: 2, contractId: 1, version: 1, disasterResponseId: 7, hotelName: 'Seaside Inn', endDate: '2026-11-20', singleRoomCount: 3 },
    { ...base, id: 3, contractId: 2, disasterResponseId: 8, hotelName: 'Harbor Hotel' },
  ]
  mocks.state = { isLoading: false, isError: false }
  mocks.refetch.mockReset()
})
afterEach(cleanup)

describe('CumulativeReportView', () => {
  it('shows one row per contract with the versions rolled up', () => {
    renderView()
    expect(screen.getAllByText('Seaside Inn')).toHaveLength(1)
    expect(screen.getByText('Harbor Hotel')).toBeInTheDocument()
    expect(screen.getByText('11/20/2026')).toBeInTheDocument() // the amended end date
  })

  it('has the Power BI columns and the grid toolbar', () => {
    renderView()
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent ?? '')
    for (const name of ['DRO', 'Hotel Name', 'Hotel Id', 'StartDate', 'EndDate', 'Single Rooms Cancelled', 'ADA Rooms Cancelled']) {
      expect(headers.some((h) => h.includes(name))).toBe(true)
    }
    const columns = screen.getAllByRole('combobox').find((c) => /columns shown/.test((c as HTMLInputElement).value))
    expect(columns).toHaveDisplayValue('18 of 18 columns shown')
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument()
  })

  it('filters with the DRO slicer and resets', async () => {
    const user = renderView()
    expect(screen.getByRole('combobox', { name: 'DRO' })).toHaveDisplayValue('All')
    await user.click(screen.getByRole('combobox', { name: 'DRO' }))
    await user.click(await screen.findByRole('menuitemcheckbox', { name: '790-25 Flood' }))
    expect(screen.queryByText('Seaside Inn')).not.toBeInTheDocument()
    expect(screen.getByText('Harbor Hotel')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Seaside Inn')).toBeInTheDocument()
  })

  it('shows empty and error messages, and refreshes', async () => {
    mocks.contracts = []
    const user = renderView()
    expect(screen.getByText(/No contracts to report/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Refresh/ }))
    expect(mocks.refetch).toHaveBeenCalledTimes(3)
    cleanup()
    mocks.state = { isLoading: false, isError: true }
    renderView()
    expect(screen.getByText(/Couldn't load the report data/)).toBeInTheDocument()
  })

  it('shows the Power BI button only when there is an embed and it is switched on', async () => {
    const user = renderView()
    await user.click(screen.getByRole('button', { name: 'Power BI' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/reports/12/powerbi')
    cleanup()
    renderView({ ...REPORT, showPowerBiButton: false })
    expect(screen.queryByRole('button', { name: 'Power BI' })).not.toBeInTheDocument()
  })
})
