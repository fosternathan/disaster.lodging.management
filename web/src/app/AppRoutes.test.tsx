import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ role: 'DrUser' as string }))

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({
    user: { displayName: 'Pat', role: mocks.role },
    isAdmin: mocks.role === 'Admin',
    canEdit: mocks.role === 'Admin' || mocks.role === 'FullAccess',
    setRole: vi.fn(),
  }),
}))
vi.mock('../features/dr-requests/DrRequestsPage', () => ({ DrRequestsPage: () => <div>DR requests screen</div> }))
vi.mock('../features/import-log/ImportLogPage', () => ({ ImportLogPage: () => <div>Import log screen</div> }))
vi.mock('../features/home/HomePage', () => ({ HomePage: () => <div>Staff home</div> }))
vi.mock('../features/settings/testData.api', () => ({ useTestDataActions: () => ({ data: undefined }) }))
vi.mock('../features/dr-requests/drSelection', () => ({
  DrSelectionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useDrSelection: () => undefined,
}))
vi.mock('./GridRefreshIndicator', () => ({ GridRefreshIndicator: () => null }))
vi.mock('./useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../features/reports/reports.api', () => ({
  useReports: () => ({
    data: [
      { id: 11, displayName: 'Accrual Report', embedUrl: 'https://example.com/a', icon: 'Money', showOnHome: true, showInNav: true, sortOrder: 1 },
      { id: 12, displayName: 'Hidden From Menu', embedUrl: 'https://example.com/b', icon: 'DataBar', showOnHome: true, showInNav: false, sortOrder: 2 },
    ],
    isLoading: false,
    isError: false,
  }),
}))

import { AppRoutes } from './AppRoutes'

function renderAt(path: string) {
  return render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>
    </FluentProvider>,
  )
}

describe('AppRoutes for a DR-only user', () => {
  afterEach(() => cleanup())

  it('shows the DR requests screen and only the Lodging Requests and Import Log navigation entries', () => {
    mocks.role = 'DrUser'
    renderAt('/')
    expect(screen.getByText('DR requests screen')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lodging Requests' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Import Logs' })).not.toBeInTheDocument()
    for (const staffLink of ['Contracts', 'Hotels', 'Clients', 'Disaster Responses', 'Settings', 'Audit Logs']) {
      expect(screen.queryByRole('link', { name: staffLink })).not.toBeInTheDocument()
    }
  })

  it.each(['/contracts', '/settings', '/disaster-responses', '/clients', '/reports', '/admin/reports'])('sends %s back to the DR requests screen', (path) => {
    mocks.role = 'DrUser'
    renderAt(path)
    expect(screen.getByText('DR requests screen')).toBeInTheDocument()
  })

  it('lets a DR user open the Import Log', () => {
    mocks.role = 'DrUser'
    renderAt('/import-log')
    expect(screen.getByText('Import log screen')).toBeInTheDocument()
  })
})

describe('AppRoutes for an administrator', () => {
  afterEach(() => cleanup())

  it('offers the Logs screen under Administration', () => {
    mocks.role = 'Admin'
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Logs' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Import Logs' })).not.toBeInTheDocument()
  })

  it('gives full-access users Import Logs in place of the admin Logs screen', () => {
    mocks.role = 'FullAccess'
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Import Logs' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Logs' })).not.toBeInTheDocument()
  })
})

describe('AppRoutes for an admin', () => {
  afterEach(() => cleanup())

  it('opens an embedded report instead of redirecting home', () => {
    mocks.role = 'Admin'
    renderAt('/reports/11')
    expect(screen.getByTitle('Accrual Report')).toHaveAttribute('src', 'https://example.com/a')
    expect(screen.queryByText('Staff home')).not.toBeInTheDocument()
  })

  it('lists menu reports then Show all in a Reports menu, and a Reports admin entry', () => {
    mocks.role = 'Admin'
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Accrual Report' })).toHaveAttribute('href', '/reports/11')
    expect(screen.queryByRole('link', { name: 'Hidden From Menu' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Show all' })).toHaveAttribute('href', '/reports')
    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute('href', '/admin/reports')
  })

  it('keeps the admin Reports screen out of non-admin navigation but shows them the Reports menu', () => {
    mocks.role = 'Viewer'
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Show all' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Reports' })).not.toBeInTheDocument()
  })

  it('shows every report on the all-reports page', () => {
    mocks.role = 'Viewer'
    renderAt('/reports')
    expect(screen.getByText('Hidden From Menu')).toBeInTheDocument()
  })
})
