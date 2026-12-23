import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ state: { data: [] as unknown[], isLoading: false, isError: false } }))
vi.mock('./clients.api', () => ({ useClientRoomHistory: () => mocks.state }))
vi.mock('../../components/downloadCsv', () => ({ downloadCsv: vi.fn() }))

import { ClientRoomHistoryPanel } from './ClientRoomHistoryPanel'

afterEach(cleanup)

const renderPanel = () =>
  render(
    <FluentProvider theme={webLightTheme}>
      <ClientRoomHistoryPanel clientId={7} />
    </FluentProvider>,
  )

describe('ClientRoomHistoryPanel', () => {
  it('shows a message when no room has been recorded', () => {
    mocks.state = { data: [], isLoading: false, isError: false }
    renderPanel()
    expect(screen.getByText(/No room number has been recorded/)).toBeInTheDocument()
  })

  it('lists each change with previous and new room, who changed it, newest first', () => {
    mocks.state = {
      isLoading: false,
      isError: false,
      data: [
        { id: 2, oldValue: '101', newValue: '205', changeType: 'Modified', changedBy: 'Pat Lee', changedAtUtc: '2026-11-05T10:00:00Z' },
        { id: 1, oldValue: null, newValue: '101', changeType: 'Added', changedBy: 'Sam Roe', changedAtUtc: '2026-11-01T09:00:00Z' },
      ],
    }
    renderPanel()
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('101')
    expect(rows[0]).toHaveTextContent('205')
    expect(rows[0]).toHaveTextContent('Pat Lee')
    expect(rows[1]).toHaveTextContent('Sam Roe')
    expect(rows[1]).toHaveTextContent('—')
  })

  it('shows an error when the history cannot be loaded', () => {
    mocks.state = { data: [], isLoading: false, isError: true }
    renderPanel()
    expect(screen.getByText(/Couldn't load the room number history/)).toBeInTheDocument()
  })
})
