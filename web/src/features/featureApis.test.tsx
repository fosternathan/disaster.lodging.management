import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiClient } = vi.hoisted(() => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    defaults: { baseURL: 'http://localhost:8080/api' },
  },
}))

vi.mock('../api/client', () => ({ apiClient }))

import { useCreateClient } from './clients/clients.api'
import { useEmailReservationReport, usePreviewAmendmentRequestId, useReservationReport } from './contracts/contracts.api'
import { useSetFeatureFlag } from './disaster-responses/disasterResponses.api'
import { useGeocodeSearch } from './hotels/hotels.api'
import { useCreateCancellationOrExtension } from './lodging-requests/lodgingRequests.api'
import { useAuditLogs } from './audit-logs/auditLogs.api'
import { useAppSettings, useUpdateAppSetting } from './settings/settings.api'

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

describe('feature API hooks', () => {
  beforeEach(() => vi.clearAllMocks())

  it('creates a client through the clients API', async () => {
    apiClient.post.mockResolvedValue({ data: { id: 4, firstName: 'Alex' } })
    const { result } = renderHook(() => useCreateClient(), { wrapper })
    const dto = {
      disasterResponseId: 2, firstName: 'Alex', lastName: 'Smith',
      numberOfPeople: 1, numberOfVehicles: 0, numberOfPets: 0,
      needsAdaRoom: false, lengthOfStayDays: 1, numberOfRooms: 1,
    }

    await act(async () => expect(await result.current.mutateAsync(dto)).toEqual({ id: 4, firstName: 'Alex' }))

    expect(apiClient.post).toHaveBeenCalledWith('/clients', dto)
  })

  it('previews an amendment request ID for the selected lodging request and action', async () => {
    apiClient.get.mockResolvedValue({ data: { requestId: '143-26C-Smith-02', templateRequestId: '143-26C-Smith-01' } })
    const { result } = renderHook(() => usePreviewAmendmentRequestId(), { wrapper })

    await act(async () => result.current.mutateAsync({ contractId: 8, lodgingRequestId: 12, actionType: 'Extension' }))

    expect(apiClient.get).toHaveBeenCalledWith('/contracts/8/amendments/request-id-preview', {
      params: { lodgingRequestId: 12, actionType: 'Extension' },
    })
  })

  it('loads a contract reservation report only while enabled', async () => {
    apiClient.get.mockResolvedValue({ data: { id: 5, contractId: 42 } })

    const closed = renderHook(() => useReservationReport(5, false), { wrapper })
    expect(closed.result.current.fetchStatus).toBe('idle')
    expect(apiClient.get).not.toHaveBeenCalled()

    const open = renderHook(() => useReservationReport(5, true), { wrapper })
    await waitFor(() => expect(open.result.current.data).toEqual({ id: 5, contractId: 42 }))
    expect(apiClient.get).toHaveBeenCalledWith('/contracts/5/reservation-report')
  })

  it('emails a reservation report as a multipart upload', async () => {
    apiClient.post.mockResolvedValue({ data: undefined })
    const { result } = renderHook(() => useEmailReservationReport(), { wrapper })
    const file = new File(['%PDF'], 'DR_789-26.pdf', { type: 'application/pdf' })

    await act(async () => result.current.mutateAsync({ contractPk: 5, file }))

    const [url, body, config] = apiClient.post.mock.calls[0]
    expect(url).toBe('/contracts/5/reservation-report/email')
    expect((body as FormData).get('file')).toBeInstanceOf(File)
    expect(config).toEqual({ headers: { 'Content-Type': 'multipart/form-data' } })
  })

  it('refreshes Lodging Requests after emailing a reservation report, since sending completes them', async () => {
    apiClient.post.mockResolvedValue({ data: undefined })
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries')
    const { result } = renderHook(() => useEmailReservationReport(), { wrapper })

    await act(async () => result.current.mutateAsync({ contractPk: 5, file: new File(['%PDF'], 'a.pdf') }))

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['lodging-requests'] })
    invalidate.mockRestore()
  })

  it('sets a Disaster Response feature flag', async () => {
    apiClient.put.mockResolvedValue({ data: { id: 2, featureFlags: [{ featureKey: 'NcsImport', isEnabled: true }] } })
    const { result } = renderHook(() => useSetFeatureFlag(), { wrapper })

    await act(async () => result.current.mutateAsync({ id: 2, featureKey: 'NcsImport', isEnabled: true }))

    expect(apiClient.put).toHaveBeenCalledWith('/disaster-responses/2/feature-flags', {
      featureKey: 'NcsImport', isEnabled: true,
    })
  })

  it('queries geocoding for hotel address lookup', async () => {
    apiClient.get.mockResolvedValue({ data: { latitude: 40, longitude: -74, addressType: 'hotel' } })
    const { result } = renderHook(() => useGeocodeSearch(), { wrapper })

    await act(async () => result.current.mutateAsync('Hotel in New York'))

    expect(apiClient.get).toHaveBeenCalledWith('/hotels/geocode', { params: { query: 'Hotel in New York' } })
  })

  it('submits an extension or cancellation from the lodging request flow', async () => {
    apiClient.post.mockResolvedValue({ data: { id: 14, actionType: 'Cancellation' } })
    const { result } = renderHook(() => useCreateCancellationOrExtension(), { wrapper })
    const dto = {
      existingLodgingRequestId: 12, actionType: 'Cancellation' as const,
      newCheckInDate: null, newCheckOutDate: '2026-11-30',
      roomsToCancel: 1, adaRoomsToCancel: 0, conferenceRoomsToCancel: 0, notes: 'One room cancelled', effectiveDate: '2026-11-20',
    }

    await act(async () => result.current.mutateAsync(dto))

    expect(apiClient.post).toHaveBeenCalledWith('/lodging-requests/cancellation-or-extension', dto)
  })

  it('loads application settings and saves one by id', async () => {
    apiClient.get.mockResolvedValue({ data: [{ id: 1, key: 'EmailFrom' }] })
    apiClient.put.mockResolvedValue({ data: { id: 1, key: 'EmailFrom', value: 'x' } })
    const list = renderHook(() => useAppSettings(), { wrapper })
    await waitFor(() => expect(list.result.current.data).toEqual([{ id: 1, key: 'EmailFrom' }]))
    expect(apiClient.get).toHaveBeenCalledWith('/settings')

    const save = renderHook(() => useUpdateAppSetting(), { wrapper })
    await act(async () => { await save.result.current.mutateAsync({ id: 1, value: 'x' }) })
    expect(apiClient.put).toHaveBeenCalledWith('/settings/1', { value: 'x' })
  })

  it('loads audit logs, and skips the request when disabled (non-admin)', async () => {
    apiClient.get.mockResolvedValue({ data: [{ id: 9 }] })
    const on = renderHook(() => useAuditLogs(), { wrapper })
    await waitFor(() => expect(on.result.current.data).toEqual([{ id: 9 }]))
    expect(apiClient.get).toHaveBeenCalledWith('/audit-logs')

    apiClient.get.mockClear()
    renderHook(() => useAuditLogs(false), { wrapper })
    expect(apiClient.get).not.toHaveBeenCalled()
  })
})
