import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ reports: [] as unknown[] }))

vi.mock('./reports.api', () => ({ useReports: () => ({ data: mocks.reports, isLoading: false, isError: false }) }))
vi.mock('./AccrualReportView', () => ({ AccrualReportView: ({ report }: { report: { displayName: string } }) => <div>Built-in screen for {report.displayName}</div> }))

import { ReportViewPage } from './ReportViewPage'

const base = { icon: 'DataBar', adminOnly: false, showOnHome: true, showInNav: true, sortOrder: 1 }

const renderAt = (path: string) =>
  render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/reports/:id" element={<ReportViewPage />} />
          <Route path="/reports/:id/powerbi" element={<ReportViewPage powerBiOnly />} />
        </Routes>
      </MemoryRouter>
    </FluentProvider>,
  )

beforeEach(() => {
  mocks.reports = [
    { ...base, id: 1, displayName: 'Plain', embedUrl: 'https://example.com/plain' },
    { ...base, id: 2, displayName: 'Live accrual', embedUrl: 'https://example.com/pbi', builtInReport: 'Accrual', showPowerBiButton: true },
    { ...base, id: 3, displayName: 'Live only', embedUrl: '', builtInReport: 'Accrual' },
  ]
})
afterEach(cleanup)

describe('ReportViewPage', () => {
  it('embeds a plain Power BI report', () => {
    renderAt('/reports/1')
    expect(screen.getByTitle('Plain')).toHaveAttribute('src', 'https://example.com/plain')
  })

  it('opens the built-in screen for a built-in report', () => {
    renderAt('/reports/2')
    expect(screen.getByText('Built-in screen for Live accrual')).toBeInTheDocument()
    expect(screen.queryByTitle('Live accrual')).not.toBeInTheDocument()
  })

  it('shows the Power BI embed of a built-in report on its /powerbi route', () => {
    renderAt('/reports/2/powerbi')
    expect(screen.getByTitle('Live accrual')).toHaveAttribute('src', 'https://example.com/pbi')
  })

  it('puts Power BI in the breadcrumb of a built-in Power BI view, but not for a plain report', () => {
    render(
      <FluentProvider theme={webLightTheme}>
        <MemoryRouter initialEntries={[{ pathname: '/reports/2/powerbi', state: { fromLabel: 'Live accrual' } }]}>
          <Routes>
            <Route path="/reports/:id/powerbi" element={<ReportViewPage powerBiOnly />} />
          </Routes>
        </MemoryRouter>
      </FluentProvider>,
    )
    expect(screen.getByRole('button', { name: 'Live accrual' })).toBeInTheDocument()
    expect(screen.getByText('Power BI')).toBeInTheDocument()
    cleanup()
    render(
      <FluentProvider theme={webLightTheme}>
        <MemoryRouter initialEntries={[{ pathname: '/reports/1', state: { fromLabel: 'Reports' } }]}>
          <Routes>
            <Route path="/reports/:id" element={<ReportViewPage />} />
          </Routes>
        </MemoryRouter>
      </FluentProvider>,
    )
    expect(screen.queryByText('Power BI')).not.toBeInTheDocument()
  })

  it('says so when a built-in report has no Power BI embed to show', () => {
    renderAt('/reports/3/powerbi')
    expect(screen.getByText('This report has no Power BI embed.')).toBeInTheDocument()
  })

  it('warns when the report no longer exists', () => {
    renderAt('/reports/99')
    expect(screen.getByText('That report no longer exists.')).toBeInTheDocument()
  })
})
