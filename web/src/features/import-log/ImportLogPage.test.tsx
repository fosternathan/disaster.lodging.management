import { cleanup, render, screen } from '@testing-library/react'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImportLogEntry } from '../../api/types'

const mocks = vi.hoisted(() => ({
  role: 'Admin' as string,
  data: [] as unknown[],
  isLoading: false,
  isError: false,
  enabledArg: undefined as boolean | undefined,
}))

vi.mock('./importLog.api', async (orig) => ({
  ...(await orig<typeof import('./importLog.api')>()),
  useImportLog: (enabled?: boolean) => {
    mocks.enabledArg = enabled
    return { data: mocks.isLoading || mocks.isError ? undefined : mocks.data, isLoading: mocks.isLoading, isError: mocks.isError }
  },
}))
vi.mock('../../auth/AuthContext', () => ({ useAuth: () => ({ user: { displayName: 'Pat', role: mocks.role } }) }))

import { ImportLogPage } from './ImportLogPage'

const ENTRY = (over: Partial<ImportLogEntry> = {}): ImportLogEntry => ({
  id: 1,
  processedAtUtc: '2026-09-10T14:05:00Z',
  receivedAtUtc: '2026-09-10T14:00:00Z',
  subject: '570-2027 Request 570-0335 - Example',
  fromAddress: 'pat.example@example.org',
  outcome: 'Imported',
  message: 'Created request 570-27-0001 for 570-0335.',
  disasterResponseId: 7,
  disasterResponse: '570-27 Perry County',
  requestId: '570-27-0001',
  ...over,
})

function renderPage() {
  return render(
    <FluentProvider theme={webLightTheme}>
      <MemoryRouter><ImportLogPage /></MemoryRouter>
    </FluentProvider>,
  )
}

describe('Import Log page', () => {
  beforeEach(() => {
    mocks.role = 'Admin'
    mocks.data = [ENTRY()]
    mocks.isLoading = false
    mocks.isError = false
  })
  afterEach(() => cleanup())

  it('shows each email with its status, reason, Disaster Response and request', () => {
    renderPage()

    expect(screen.getByText('Imported')).toBeInTheDocument()
    expect(screen.getByText('Created request 570-27-0001 for 570-0335.')).toBeInTheDocument()
    expect(screen.getByText('570-27 Perry County')).toBeInTheDocument()
    expect(screen.getByText('570-2027 Request 570-0335 - Example')).toBeInTheDocument()
    expect(screen.getByText('pat.example@example.org')).toBeInTheDocument()
    expect(screen.getByText('570-27-0001')).toBeInTheDocument()
  })

  it('shows the status and reason for a rejected email', () => {
    mocks.data = [ENTRY({ outcome: 'ImportNotEnabled', message: 'Disaster Response 570-2027 (Perry County) was found but Import Lodging Requests is not enabled for it.', requestId: null })]

    renderPage()

    expect(screen.getByText('Import not enabled')).toBeInTheDocument()
    expect(screen.getByText(/Import Lodging Requests is not enabled for it/)).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument() // no request was created
  })

  it.each([
    ['DrNotFound', 'DR not found'],
    ['DrNotOpen', 'DR not open'],
    ['OriginalNotFound', 'Original not found'],
    ['Duplicate', 'Duplicate'],
    ['Rejected', 'Rejected'],
    ['Ignored', 'Ignored'],
  ] as const)('labels the %s outcome as "%s"', (outcome, label) => {
    mocks.data = [ENTRY({ outcome, disasterResponse: null, disasterResponseId: null, requestId: null })]

    renderPage()

    expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('has the standard grid toolbar', () => {
    renderPage()

    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeInTheDocument()
    expect(screen.getByRole('combobox')).toHaveDisplayValue(/columns shown/)
  })

  it('shows newest first', () => {
    mocks.data = [
      ENTRY({ id: 1, subject: 'older', processedAtUtc: '2026-09-01T10:00:00Z' }),
      ENTRY({ id: 2, subject: 'newer', processedAtUtc: '2026-09-02T10:00:00Z' }),
    ]

    renderPage()

    const subjects = screen.getAllByText(/^(older|newer)$/).map((e) => e.textContent)
    expect(subjects).toEqual(['newer', 'older'])
  })

  it('lets a DR user see the log', () => {
    mocks.role = 'DrUser'

    renderPage()

    expect(mocks.enabledArg).toBe(true)
    expect(screen.getByText('Imported')).toBeInTheDocument()
  })

  it.each(['FullAccess', 'Viewer'])('lets a %s user read the import log', (role) => {
    mocks.role = role

    renderPage()

    expect(mocks.enabledArg).toBe(true)
    expect(screen.queryByText('Access required')).not.toBeInTheDocument()
    expect(screen.getByText('Imported')).toBeInTheDocument()
  })

  it('shows an error when the log cannot be loaded', () => {
    mocks.isError = true

    renderPage()

    expect(screen.getByText(/Couldn't load the import log/)).toBeInTheDocument()
  })

  it('shows a spinner while loading', () => {
    mocks.isLoading = true

    renderPage()

    expect(screen.getByText('Loading import log...')).toBeInTheDocument()
  })
})
