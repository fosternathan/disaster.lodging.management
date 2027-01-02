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

import * as clientsApi from './clients/clients.api'
import * as contractsApi from './contracts/contracts.api'
import * as templatesApi from './settings/contractTemplates.api'
import * as drApi from './disaster-responses/disasterResponses.api'
import * as hotelsApi from './hotels/hotels.api'
import * as lrApi from './lodging-requests/lodgingRequests.api'

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  return { wrapper, invalidate }
}

/** Every mutation hook: what it sends, and which cached lists it refreshes afterwards. */
type MutationCase = {
  name: string
  hook: () => { mutateAsync: (input: never) => Promise<unknown> }
  input: unknown
  method: 'post' | 'put' | 'delete' | 'get'
  expectedArgs: unknown[]
  invalidates: string[]
}

const DTO = { any: 'payload' }
const FILE = new File(['x'], 'signed.pdf', { type: 'application/pdf' })

const MUTATIONS: MutationCase[] = [
  { name: 'create client', hook: clientsApi.useCreateClient, input: DTO, method: 'post', expectedArgs: ['/clients', DTO], invalidates: ['clients'] },
  { name: 'update client', hook: clientsApi.useUpdateClient, input: { id: 3, dto: DTO }, method: 'put', expectedArgs: ['/clients/3', DTO], invalidates: ['clients'] },
  { name: 'delete client', hook: clientsApi.useDeleteClient, input: 3, method: 'delete', expectedArgs: ['/clients/3'], invalidates: ['clients'] },

  { name: 'create hotel', hook: hotelsApi.useCreateHotel, input: DTO, method: 'post', expectedArgs: ['/hotels', DTO], invalidates: ['hotels'] },
  { name: 'update hotel', hook: hotelsApi.useUpdateHotel, input: { id: 4, dto: DTO }, method: 'put', expectedArgs: ['/hotels/4', DTO], invalidates: ['hotels'] },
  { name: 'delete hotel', hook: hotelsApi.useDeleteHotel, input: 4, method: 'delete', expectedArgs: ['/hotels/4'], invalidates: ['hotels'] },

  { name: 'create disaster response', hook: drApi.useCreateDisasterResponse, input: DTO, method: 'post', expectedArgs: ['/disaster-responses', DTO], invalidates: ['disaster-responses'] },
  { name: 'update disaster response', hook: drApi.useUpdateDisasterResponse, input: { id: 2, dto: DTO }, method: 'put', expectedArgs: ['/disaster-responses/2', DTO], invalidates: ['disaster-responses'] },
  { name: 'delete disaster response', hook: drApi.useDeleteDisasterResponse, input: 2, method: 'delete', expectedArgs: ['/disaster-responses/2'], invalidates: ['disaster-responses'] },

  { name: 'create lodging request', hook: lrApi.useCreateLodgingRequest, input: DTO, method: 'post', expectedArgs: ['/lodging-requests', DTO], invalidates: ['lodging-requests'] },
  { name: 'update lodging request', hook: lrApi.useUpdateLodgingRequest, input: { id: 5, dto: DTO }, method: 'put', expectedArgs: ['/lodging-requests/5', DTO], invalidates: ['lodging-requests'] },
  { name: 'delete lodging request', hook: lrApi.useDeleteLodgingRequest, input: 5, method: 'delete', expectedArgs: ['/lodging-requests/5'], invalidates: ['lodging-requests'] },
  { name: 'cancellation or extension', hook: lrApi.useCreateCancellationOrExtension, input: DTO, method: 'post', expectedArgs: ['/lodging-requests/cancellation-or-extension', DTO], invalidates: ['lodging-requests', 'contracts'] },

  { name: 'create contract', hook: contractsApi.useCreateContract, input: DTO, method: 'post', expectedArgs: ['/contracts', DTO], invalidates: ['contracts'] },
  { name: 'update contract', hook: contractsApi.useUpdateContract, input: { id: 8, dto: DTO }, method: 'put', expectedArgs: ['/contracts/8', DTO], invalidates: ['contracts'] },
  { name: 'delete contract', hook: contractsApi.useDeleteContract, input: 8, method: 'delete', expectedArgs: ['/contracts/8'], invalidates: ['contracts'] },
  { name: 'set contract lodging requests', hook: contractsApi.useSetContractLodgingRequests, input: { id: 8, lodgingRequestIds: [1, 2] }, method: 'put', expectedArgs: ['/contracts/8/lodging-requests', { lodgingRequestIds: [1, 2] }], invalidates: ['contracts', 'lodging-requests'] },
  { name: 'create amendment', hook: contractsApi.useCreateContractAmendment, input: { contractId: 8, dto: DTO }, method: 'post', expectedArgs: ['/contracts/8/amendments', DTO], invalidates: ['contracts', 'lodging-requests'] },
  { name: 'preview amendment', hook: contractsApi.usePreviewContractAmendment, input: { contractId: 8, dto: DTO }, method: 'post', expectedArgs: ['/contracts/8/amendments/preview', DTO], invalidates: [] },
  { name: 'update amendment', hook: contractsApi.useUpdateContractAmendment, input: { contractId: 8, amendmentId: 9, changeDescription: 'x', startDate: '2026-11-01', endDate: '2026-11-02' }, method: 'put', expectedArgs: ['/contracts/8/amendments/9', { changeDescription: 'x', startDate: '2026-11-01', endDate: '2026-11-02' }], invalidates: ['contracts'] },
  { name: 'delete amendment', hook: contractsApi.useDeleteContractAmendment, input: { contractId: 8, amendmentId: 9 }, method: 'delete', expectedArgs: ['/contracts/8/amendments/9'], invalidates: ['contracts'] },
  { name: 'delete document', hook: contractsApi.useDeleteContractDocument, input: { contractId: 8, documentId: 6 }, method: 'delete', expectedArgs: ['/contracts/8/documents/6'], invalidates: ['contracts'] },
  { name: 'create link', hook: contractsApi.useCreateContractLink, input: { contractId: 8, name: 'Folder', url: 'https://x.org' }, method: 'post', expectedArgs: ['/contracts/8/links', { name: 'Folder', url: 'https://x.org', adminOnly: false }], invalidates: ['contracts'] },
  { name: 'delete link', hook: contractsApi.useDeleteContractLink, input: { contractId: 8, linkId: 7 }, method: 'delete', expectedArgs: ['/contracts/8/links/7'], invalidates: ['contracts'] },
  { name: 'create signing document', hook: contractsApi.useCreateSigningDocument, input: { contractId: 8, contractTemplateId: 3, notes: 'Note' }, method: 'post', expectedArgs: ['/contracts/8/signing-document', { contractTemplateId: 3, notes: 'Note' }], invalidates: ['contracts'] },
  { name: 'add contract template', hook: templatesApi.useSaveContractTemplate, input: { template: DTO }, method: 'post', expectedArgs: ['/contract-templates', DTO], invalidates: ['contractTemplates', 'contractSigningTemplates', 'auditLogs', 'signing'] },
  { name: 'save contract template', hook: templatesApi.useSaveContractTemplate, input: { id: 4, template: DTO }, method: 'put', expectedArgs: ['/contract-templates/4', DTO], invalidates: ['contractTemplates', 'contractSigningTemplates', 'auditLogs', 'signing'] },
  { name: 'delete contract template', hook: templatesApi.useDeleteContractTemplate, input: 4, method: 'delete', expectedArgs: ['/contract-templates/4'], invalidates: ['contractTemplates', 'contractSigningTemplates', 'auditLogs', 'signing'] },
  { name: 'remove signing document', hook: contractsApi.useRemoveSigningDocument, input: 8, method: 'delete', expectedArgs: ['/contracts/8/signing-document'], invalidates: ['contracts'] },
]

describe('feature API mutation hooks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const method of ['get', 'post', 'put', 'delete'] as const) apiClient[method].mockResolvedValue({ data: { ok: true } })
  })

  it.each(MUTATIONS)('$name calls the right endpoint and refreshes $invalidates', async ({ hook, input, method, expectedArgs, invalidates }) => {
    const { wrapper, invalidate } = setup()
    const { result } = renderHook(() => hook(), { wrapper })

    await act(async () => { await result.current.mutateAsync(input as never) })

    expect(apiClient[method]).toHaveBeenCalledWith(...expectedArgs)
    expect(invalidate.mock.calls.map(([filters]) => (filters as { queryKey: string[] }).queryKey[0])).toEqual(invalidates)
  })

  it('uploads a contract document as multipart form data', async () => {
    const { wrapper, invalidate } = setup()
    const { result } = renderHook(() => contractsApi.useUploadContractDocument(), { wrapper })

    await act(async () => { await result.current.mutateAsync({ contractId: 8, file: FILE }) })

    const [url, body] = apiClient.post.mock.calls[0]
    expect(url).toBe('/contracts/8/documents')
    expect(body).toBeInstanceOf(FormData)
    expect((body as FormData).get('file')).toBe(FILE)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['contracts'] })
  })

  it('downloads a document through the API client as a blob (so the auth token is sent)', async () => {
    const { wrapper } = setup()
    const blob = new Blob(['x'])
    apiClient.get.mockResolvedValue({ data: blob })
    const createUrl = vi.fn(() => 'blob:doc')
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL }
    URL.createObjectURL = createUrl
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const { result } = renderHook(() => contractsApi.useDownloadContractDocument(), { wrapper })
    await act(async () => { await result.current.mutateAsync({ contractId: 8, documentId: 6, fileName: 'a.pdf' }) })

    expect(apiClient.get).toHaveBeenCalledWith('/contracts/8/documents/6/download', { responseType: 'blob' })
    expect(createUrl).toHaveBeenCalledWith(blob)
    expect(click).toHaveBeenCalled()
    click.mockRestore()
    URL.createObjectURL = original.create
    URL.revokeObjectURL = original.revoke
  })
})

describe('feature API query hooks', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([
    { name: 'clients', hook: () => clientsApi.useClients(7), url: '/clients', params: { disasterResponseId: 7 } },
    { name: 'contracts', hook: () => contractsApi.useContracts(7), url: '/contracts', params: { disasterResponseId: 7 } },
    { name: 'lodging requests', hook: () => lrApi.useLodgingRequests(7), url: '/lodging-requests', params: { disasterResponseId: 7 } },
    { name: 'all clients', hook: () => clientsApi.useClients(), url: '/clients', params: { disasterResponseId: undefined } },
  ])('loads $name filtered by disaster response', async ({ hook, url, params }) => {
    apiClient.get.mockResolvedValue({ data: [{ id: 1 }] })
    const { wrapper } = setup()
    const { result } = renderHook(() => hook() as { data?: unknown }, { wrapper })

    await waitFor(() => expect(result.current.data).toEqual([{ id: 1 }]))
    expect(apiClient.get).toHaveBeenCalledWith(url, { params })
  })

  it.each([
    { name: 'hotels', hook: hotelsApi.useHotels, url: '/hotels' },
    { name: 'disaster responses', hook: drApi.useDisasterResponses, url: '/disaster-responses' },
  ])('loads all $name', async ({ hook, url }) => {
    apiClient.get.mockResolvedValue({ data: [{ id: 1 }] })
    const { wrapper } = setup()
    const { result } = renderHook(() => hook(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual([{ id: 1 }]))
    expect(apiClient.get).toHaveBeenCalledWith(url)
  })

  it('surfaces a failed load as an error state', async () => {
    apiClient.get.mockRejectedValue(new Error('network down'))
    const { wrapper } = setup()
    const { result } = renderHook(() => hotelsApi.useHotels(), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
  })
})
