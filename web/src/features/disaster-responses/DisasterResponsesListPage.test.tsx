import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DisasterResponse } from '../../api/types'

const DR = { id: 7, name: 'Winter Storm', drNumber: 789, fiscalYear: 2025, droNumber: '789-25', status: 'Open', featureFlags: [], allowStaffRequests: true, allowClientRequests: true, userCount: 1 } as unknown as DisasterResponse
const idle = { mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }

vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ isAdmin: true }) }))
vi.mock('./disasterResponses.api', () => ({
  useDisasterResponses: () => ({ data: [DR], isLoading: false, isError: false }),
  useCreateDisasterResponse: () => idle,
  useUpdateDisasterResponse: () => idle,
  useDeleteDisasterResponse: () => idle,
  useSetFeatureFlag: () => idle,
}))

import { DisasterResponsesListPage } from './DisasterResponsesListPage'

describe('Disaster Responses screen', () => {
  afterEach(() => cleanup())

  it('keeps every column at its full width so the DRO Number never overlaps the actions on a narrow screen', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <FluentProvider theme={webLightTheme}>
          <MemoryRouter><DisasterResponsesListPage /></MemoryRouter>
        </FluentProvider>
      </QueryClientProvider>,
    )

    expect(screen.getByRole('button', { name: 'Edit Winter Storm' })).toBeInTheDocument()
    const table = container.querySelector('[role="table"], table') as HTMLElement
    // The table scrolls sideways instead of squeezing the columns together (the "fit to columns" minimum width is much wider than the bare per-column minimum).
    expect(parseInt(table.style.minWidth, 10)).toBeGreaterThan(9 * 72)
  })
})
