import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getErrorMessage } from './errors'
import { apiClient } from './client'
import { getSessionToken, setSessionToken, clearSessionToken } from '../auth/session'
import { roleOverride } from '../auth/msal'
import {
  CLIENT_STATUS_LABELS,
  CONTRACT_AVAILABILITY_LABELS,
  CONTRACT_STATUS_LABELS,
  DISASTER_RESPONSE_STATUS_LABELS,
  LODGING_REQUEST_ACTION_TYPE_LABELS,
  LODGING_REQUEST_STATUS_LABELS,
  RESERVATION_TYPE_LABELS,
  formatDisasterResponse,
} from './labels'
import { AuthProvider, useAuth } from '../auth/AuthContext'
import { RoleGate } from '../auth/RoleGate'

const axiosError = (data: unknown) =>
  new AxiosError('Request failed', 'ERR', undefined, undefined, { status: 400, data } as AxiosResponse)

describe('getErrorMessage', () => {
  it('returns the API plain-text message', () => {
    expect(getErrorMessage(axiosError('Name is required.'))).toBe('Name is required.')
  })

  it('returns a ProblemDetails title', () => {
    expect(getErrorMessage(axiosError({ title: 'One or more validation errors occurred.' }))).toBe('One or more validation errors occurred.')
  })

  it.each([
    ['a blank body', axiosError('  ')],
    ['an unknown body shape', axiosError({ detail: 'x' })],
    ['a non-Axios error', new Error('boom')],
    ['undefined', undefined],
  ])('falls back for %s', (_, error) => {
    expect(getErrorMessage(error)).toBe('Something went wrong.')
    expect(getErrorMessage(error, 'Custom fallback')).toBe('Custom fallback')
  })
})

describe('labels', () => {
  it('formats a disaster response as DRO number and name', () => {
    expect(formatDisasterResponse({ drNumber: 789, fiscalYear: 2025, name: 'Winter Storm' })).toBe('789-2025 Winter Storm')
  })

  it.each([
    ['client status', CLIENT_STATUS_LABELS, { CheckedIn: 'Checked In', LockedOut: 'Locked Out' }],
    ['lodging request status', LODGING_REQUEST_STATUS_LABELS, { InProgress: 'In Progress' }],
    ['action type', LODGING_REQUEST_ACTION_TYPE_LABELS, { CheckOut: 'Check Out', RoomHotelMove: 'Room/Hotel Move' }],
    ['reservation type', RESERVATION_TYPE_LABELS, { Client: 'Client', Ftap: 'FTAP' }],
    ['contract status', CONTRACT_STATUS_LABELS, { Voided: 'Voided' }],
    ['contract availability', CONTRACT_AVAILABILITY_LABELS, { Archived: 'Archived' }],
    ['disaster response status', DISASTER_RESPONSE_STATUS_LABELS, { Closed: 'Closed' }],
  ])('has human-readable %s labels', (_, labels, expected) => {
    expect(labels).toMatchObject(expected)
    for (const label of Object.values(labels)) expect(label.trim()).not.toBe('')
  })
})

describe('apiClient sign-in headers', () => {
  const requestInterceptor = () =>
    (apiClient.interceptors.request as unknown as {
      handlers: { fulfilled: (c: InternalAxiosRequestConfig) => Promise<InternalAxiosRequestConfig> }[]
    }).handlers[0].fulfilled

  afterEach(() => {
    clearSessionToken()
    roleOverride.role = null
  })

  it('sends the session token as a Bearer token when there is one', async () => {
    setSessionToken('lo_test-token')

    const config = await requestInterceptor()({ headers: {} } as InternalAxiosRequestConfig)

    expect(config.headers.Authorization).toBe('Bearer lo_test-token')
  })

  it('sends no Authorization header when signed out', async () => {
    clearSessionToken()

    const config = await requestInterceptor()({ headers: {} } as InternalAxiosRequestConfig)

    expect(config.headers.Authorization).toBeUndefined()
  })

  it('sends the testing role override when an Admin is acting as another role', async () => {
    roleOverride.role = 'Viewer'

    const config = await requestInterceptor()({ headers: {} } as InternalAxiosRequestConfig)

    expect(config.headers['X-Role-Override']).toBe('Viewer')
  })
})

describe('AuthProvider', () => {
  const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>

  beforeEach(() => {
    localStorage.clear()
    clearSessionToken()
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  const meAs = (role: string) =>
    vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { userName: 'pat@example.org', role, actualRole: role } })

  it('shows the sign-in page with the Microsoft option disabled when Entra is not configured', async () => {
    render(<AuthProvider><span>app</span></AuthProvider>)

    expect(screen.queryByText('app')).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Sign in with Microsoft' })).toBeDisabled()
    expect(screen.getByText('Sign in with email')).toBeInTheDocument()
  })

  it('signs in with a stored session and takes the role from the API', async () => {
    setSessionToken('lo_stored')
    meAs('Viewer')

    const { result } = renderHook(() => useAuth(), { wrapper })

    await vi.waitFor(() => expect(result.current?.user.role).toBe('Viewer'))
    expect(result.current?.isAdmin).toBe(false)
    expect(result.current?.canEdit).toBe(false)
    expect(result.current?.user.email).toBe('pat@example.org')
  })

  it('offers role switching only to an Admin outside Production, and only for testing', async () => {
    setSessionToken('lo_stored')
    meAs('Admin')

    const { result } = renderHook(() => useAuth(), { wrapper })

    await vi.waitFor(() => expect(result.current?.user.role).toBe('Admin'))
    expect(result.current?.canSwitchRole).toBe(true)

    act(() => result.current?.setRole('FullAccess'))

    expect(result.current?.user.role).toBe('FullAccess')
    expect(result.current?.canEdit).toBe(true)
    expect(result.current?.isAdmin).toBe(false)
  })

  it('does not offer role switching to a non-Admin', async () => {
    setSessionToken('lo_stored')
    meAs('FullAccess')

    const { result } = renderHook(() => useAuth(), { wrapper })

    await vi.waitFor(() => expect(result.current?.user.role).toBe('FullAccess'))
    expect(result.current?.canSwitchRole).toBe(false)
  })

  it('returns to the sign-in page with a message when the API refuses the session', async () => {
    setSessionToken('lo_stored')
    vi.spyOn(apiClient, 'get').mockRejectedValue(Object.assign(new Error('401'), { isAxiosError: true, response: { status: 401 } }))

    render(<AuthProvider><span>app</span></AuthProvider>)

    expect(await screen.findByText('Your session has ended. Sign in again.')).toBeInTheDocument()
    expect(getSessionToken()).toBeNull()
  })

  it('RoleGate shows children only to allowed roles', async () => {
    setSessionToken('lo_stored')
    meAs('Viewer')
    render(
      <AuthProvider>
        <RoleGate allow={['Admin']} fallback={<span>no access</span>}>
          <span>admin tools</span>
        </RoleGate>
        <RoleGate allow={['Viewer', 'Admin']}>
          <span>read tools</span>
        </RoleGate>
      </AuthProvider>,
    )

    expect(await screen.findByText('read tools')).toBeInTheDocument()
    expect(screen.queryByText('admin tools')).not.toBeInTheDocument()
    expect(screen.getByText('no access')).toBeInTheDocument()
  })

  it('throws when used outside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useAuth())).toThrow('useAuth must be used within an AuthProvider')
  })
})
