import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClientContractsPanel, ClientHotelsPanel, buildClientStays } from './ClientContractsPanel'
import type { Contract, Hotel, LodgingRequest } from '../../api/types'

// A renamed Reservation Type, as an admin could set it on the Lookups page.
vi.mock('../lookups/lookups.api', () => ({
  useLookupCategory: () => ({ labelFor: (code: string) => (code === 'Block' ? 'Room Block' : code) }),
}))

afterEach(cleanup)

const hotels = [
  { id: 1, name: 'Hotel One', city: 'Austin', stateCode: 'TX', contactPhone: '555-1', arePetsAllowed: true },
  { id: 2, name: 'Hotel Two', city: 'Dallas', stateCode: 'TX', contactPhone: '555-2', arePetsAllowed: false },
] as Hotel[]
const contracts = [
  { id: 10, contractId: 100, version: 1, availability: 'Open', reservationType: 'Block', startDate: '2026-01-01', endDate: '2026-02-01' },
  { id: 20, contractId: 200, version: 2, availability: 'Open', reservationType: 'Block', startDate: '2026-01-01', endDate: '2026-02-01' },
] as unknown as Contract[]
const request = (id: number, requestDate: string, hotelId: number | null, contractId: number | null) =>
  ({ id, requestId: `R${id}`, requestDate, hotelId, contractId, hotelName: null }) as unknown as LodgingRequest

describe('buildClientStays', () => {
  it('returns one stay for a client who has not moved', () => {
    const stays = buildClientStays([request(1, '2026-01-02', 1, 10), request(2, '2026-01-03', 1, 10)], hotels, contracts)
    expect(stays).toHaveLength(1)
    expect(stays[0].hotel?.name).toBe('Hotel One')
    expect(stays[0].contract?.contractId).toBe(100)
  })

  it('returns previous then current stays after a move', () => {
    const stays = buildClientStays([request(2, '2026-01-05', 2, 20), request(1, '2026-01-02', 1, 10)], hotels, contracts)
    expect(stays.map((s) => s.hotelId)).toEqual([1, 2])
  })

  it('finds the contract when it is linked from the contract side or only by hotel', () => {
    const linkedContracts = [
      { id: 30, contractId: 300, version: 1, hotelId: 1, availability: 'Active', lodgingRequestIds: [1] },
      { id: 31, contractId: 301, version: 3, hotelId: 1, availability: 'Inactive', lodgingRequestIds: [] },
    ] as unknown as Contract[]
    const none = [request(1, '2026-01-02', 1, null)]
    // The request has no contractId, but contract 300 lists it.
    expect(buildClientStays(none, hotels, linkedContracts)[0].contract?.id).toBe(30)
    // No contract lists the request: fall back to the hotel's Active contract over a newer Inactive one.
    const byHotel = [
      { id: 32, contractId: 302, version: 1, hotelId: 1, availability: 'Inactive', lodgingRequestIds: [] },
      { id: 33, contractId: 303, version: 2, hotelId: 1, availability: 'Active', lodgingRequestIds: [] },
      { id: 34, contractId: 304, version: 9, hotelId: 2, availability: 'Active', lodgingRequestIds: [] },
    ] as unknown as Contract[]
    expect(buildClientStays(none, hotels, byHotel)[0].contract?.id).toBe(33)
    expect(buildClientStays([request(1, '2026-01-02', 2, null)], [], [])[0].contract).toBeUndefined()
  })

  it('ignores requests with no hotel', () => {
    expect(buildClientStays([request(1, '2026-01-02', null, null)], hotels, contracts)).toEqual([])
  })
})

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={webLightTheme}>{ui}</FluentProvider>)
const moved = [request(1, '2026-01-02', 1, 10), request(2, '2026-01-05', 2, 20)]

describe('ClientHotelsPanel', () => {
  it('shows an empty message when there are no stays', () => {
    wrap(<ClientHotelsPanel stays={[]} onOpenHotel={vi.fn()} />)
    expect(screen.getByText(/No hotel is assigned/)).toBeInTheDocument()
  })

  it('shows the current and previous hotel after a move and opens each hotel with a Go to button', async () => {
    const user = userEvent.setup()
    const onOpenHotel = vi.fn()
    wrap(<ClientHotelsPanel stays={buildClientStays(moved, hotels, contracts)} onOpenHotel={onOpenHotel} />)
    expect(screen.getByLabelText('Current hotel')).toHaveTextContent('Hotel Two')
    expect(screen.getByLabelText('Previous hotel')).toHaveTextContent('Hotel One')
    expect(screen.queryByText(/200-2|v2/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Go to hotel Hotel One' }))
    expect(onOpenHotel).toHaveBeenCalledWith(1)
  })
})

describe('ClientContractsPanel', () => {
  it('shows an empty message when there are no stays', () => {
    wrap(<ClientContractsPanel stays={[]} onOpenContract={vi.fn()} />)
    expect(screen.getByText(/No contract is associated/)).toBeInTheDocument()
  })

  it('shows the contract for each hotel stay and opens it with a Go to button, without hotel details', async () => {
    const user = userEvent.setup()
    const onOpenContract = vi.fn()
    wrap(<ClientContractsPanel stays={buildClientStays(moved, hotels, contracts)} onOpenContract={onOpenContract} />)
    expect(screen.getByLabelText('Contract for Hotel Two')).toHaveTextContent('200-2')
    expect(screen.getByLabelText('Contract for Hotel One')).toHaveTextContent('100-1')
    // The Reservation Type shows the lookup's current name, not a built-in label.
    expect(screen.getByLabelText('Contract for Hotel One')).toHaveTextContent('Room Block')
    expect(screen.queryByText('Phone')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Go to contract 200-2' }))
    expect(onOpenContract).toHaveBeenCalledWith(20)
  })
})
