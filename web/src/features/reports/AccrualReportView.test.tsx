import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Report } from '../../api/types'

const mocks = vi.hoisted(() => ({
  contracts: [] as unknown[],
  contractsState: { isLoading: false, isError: false },
  refetch: vi.fn(),
}))

vi.mock('../contracts/contracts.api', () => ({
  useContracts: () => ({ data: mocks.contracts, ...mocks.contractsState, isFetching: false, dataUpdatedAt: 0, refetch: mocks.refetch }),
}))
vi.mock('../disaster-responses/disasterResponses.api', () => ({
  useDisasterResponses: () => ({
    data: [
      { id: 7, name: 'Winter Storm', droNumber: '789-25' },
      { id: 8, name: 'Flood', droNumber: '790-25' },
    ],
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: mocks.refetch,
  }),
}))
vi.mock('../hotels/hotels.api', () => ({
  useHotels: () => ({ data: [{ id: 3, name: 'Seaside Inn', addressLine1: '1 Beach Rd', city: 'Tampa', stateCode: 'FL', zipCode: '33601' }], refetch: mocks.refetch }),
}))

import { AccrualReportView } from './AccrualReportView'

const base = {
  version: 0, hotelId: 3, hotelName: 'Seaside Inn', reservationType: 'Client', status: 'Executed', startDate: '2020-01-01', endDate: '2020-01-11',
  singleRoomCount: 2, doubleRoomCount: 0, adaRoomCount: 0, conferenceRoomCount: 0, singleRoomRate: 100, doubleRoomRate: 0, adaRoomRate: 0, conferenceRoomRate: 0, dailyTaxRate: 10,
}
const REPORT: Report = { id: 11, displayName: 'Accrual Report', embedUrl: 'https://example.com/pbi', icon: 'Money', adminOnly: false, showOnHome: true, showInNav: true, sortOrder: 1, builtInReport: 'Accrual', showPowerBiButton: true }

function LocationProbe() {
  const location = useLocation()
  return <span data-testid="location">{location.pathname}</span>
}

const renderView = (report: Report = REPORT) => {
  const user = userEvent.setup()
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={['/reports/11']}>
        <Routes>
          <Route path="/reports/11" element={<AccrualReportView report={report} />} />
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    </FluentProvider>,
  )
  return user
}

beforeEach(() => {
  mocks.contracts = [
    { ...base, id: 1, contractId: 1, disasterResponseId: 7 },
    { ...base, id: 2, contractId: 2, disasterResponseId: 8, hotelName: 'Harbor Hotel', hotelId: 4, reservationType: 'Staff', conferenceRoomCount: 1 },
  ]
  mocks.contractsState = { isLoading: false, isError: false }
  mocks.refetch.mockReset()
})
afterEach(cleanup)

const pick = async (user: ReturnType<typeof userEvent.setup>, label: string, option: string) => {
  await user.click(screen.getByRole('combobox', { name: label }))
  await user.click(await screen.findByRole('menuitemcheckbox', { name: option }))
}

describe('AccrualReportView', () => {
  it('titles the screen with the report name and shows every contract with the summary totals', () => {
    renderView()
    expect(screen.getByText('Accrual Report')).toBeInTheDocument()
    expect(screen.getByText('Seaside Inn')).toBeInTheDocument()
    expect(screen.getByText('Harbor Hotel')).toBeInTheDocument()
    expect(screen.getByText('1 Beach Rd, Tampa, FL 33601')).toBeInTheDocument()
    // contract 1: 2 rooms x $110 x 10 nights = 2,200; contract 2 also has a conference room (rate 0 + tax 10): 2,300
    expect(screen.getByText('Contract cost').nextSibling).toHaveTextContent('$4,500.00')
    expect(screen.getByText('Remaining').nextSibling).toHaveTextContent('$0.00')
  })

  it('has the three Power BI slicers (DRO, Report Type, Include Conference Rooms) and a Report Date', () => {
    renderView()
    for (const name of ['DRO', 'Report Type', 'Include Conference Rooms']) expect(screen.getByRole('combobox', { name })).toHaveDisplayValue('All')
    expect(screen.getByLabelText('Report Date')).toHaveAttribute('type', 'date')
  })

  it('filters by DRO and updates the totals', async () => {
    const user = renderView()
    await pick(user, 'DRO', '790-25 Flood')
    expect(screen.queryByText('Seaside Inn')).not.toBeInTheDocument()
    expect(screen.getByText('Harbor Hotel')).toBeInTheDocument()
    expect(screen.getByText('Contract cost').nextSibling).toHaveTextContent('$2,300.00')
  })

  it('filters by report type and by conference rooms', async () => {
    const user = renderView()
    await pick(user, 'Report Type', 'Staff')
    expect(screen.queryByText('Seaside Inn')).not.toBeInTheDocument()
    expect(screen.getByText('Harbor Hotel')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.getByText('Seaside Inn')).toBeInTheDocument()
    await pick(user, 'Include Conference Rooms', 'No')
    expect(screen.getByText('Seaside Inn')).toBeInTheDocument()
    expect(screen.queryByText('Harbor Hotel')).not.toBeInTheDocument()
  })

  it('shows a message when the filters leave nothing', async () => {
    const user = renderView()
    await pick(user, 'DRO', '789-25 Winter Storm')
    await pick(user, 'Report Type', 'Staff')
    expect(screen.getByText(/No contracts match the filters/)).toBeInTheDocument()
  })

  it('moves cost to date with the Report Date (historical view)', () => {
    renderView()
    // Today the 2020 contracts are finished, so everything has accrued.
    expect(screen.getByText('Cost to date').nextSibling).toHaveTextContent('$4,500.00')
    fireEvent.change(screen.getByLabelText('Report Date'), { target: { value: '2020-01-04' } })
    // 3 nights elapsed: 2 x 110 x 3 + (2 x 110 + 10) x 3
    expect(screen.getByText('Cost to date').nextSibling).toHaveTextContent('$1,350.00')
    expect(screen.getByText('Contract cost').nextSibling).toHaveTextContent('$4,500.00')
    fireEvent.change(screen.getByLabelText('Report Date'), { target: { value: '2019-12-01' } })
    expect(screen.getByText('Cost to date').nextSibling).toHaveTextContent('$0.00')
  })

  it('shows an empty message when there are no contracts', () => {
    mocks.contracts = []
    renderView()
    expect(screen.getByText(/No contracts to report/)).toBeInTheDocument()
  })

  it('shows an error when the data cannot be loaded', () => {
    mocks.contractsState = { isLoading: false, isError: true }
    renderView()
    expect(screen.getByText(/Couldn't load the accrual data/)).toBeInTheDocument()
  })

  it('Refresh re-reads the contracts, disaster responses and hotels', async () => {
    const user = renderView()
    await user.click(screen.getByRole('button', { name: /Refresh/ }))
    expect(mocks.refetch).toHaveBeenCalledTimes(3)
  })

  it('has the standard grid toolbar and the Power BI table columns in order', () => {
    renderView()
    const columns = screen.getAllByRole('combobox').find((c) => /columns shown/.test((c as HTMLInputElement).value))
    expect(columns).toHaveDisplayValue('27 of 27 columns shown')
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument()
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers.slice(0, 6)).toEqual(['DR', 'System Contract #', 'VCN Number', 'Hotel Number', 'Hotel Name', 'Hotel Address'].map((h) => expect.stringContaining(h)))
    expect(headers.at(-1)).toContain('Change')
  })

  it('shows the Power BI button only when the report has an embed and the button is switched on', async () => {
    const user = renderView()
    await user.click(screen.getByRole('button', { name: 'Power BI' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/reports/11/powerbi')
    cleanup()
    renderView({ ...REPORT, showPowerBiButton: false })
    expect(screen.queryByRole('button', { name: 'Power BI' })).not.toBeInTheDocument()
    cleanup()
    renderView({ ...REPORT, embedUrl: '' })
    expect(screen.queryByRole('button', { name: 'Power BI' })).not.toBeInTheDocument()
  })
})
