import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { CreateCancellationOrExtension, CreateLodgingRequest, LodgingRequest, UpdateLodgingRequest } from '../../api/types';

const KEY = 'lodging-requests';

export function useLodgingRequests(disasterResponseId?: number) {
  return useQuery({
    queryKey: [KEY, disasterResponseId ?? 'all'],
    queryFn: async () =>
      (await apiClient.get<LodgingRequest[]>('/lodging-requests', { params: { disasterResponseId } })).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

/** The Request Id a new request would get; disabled until the DR (and, for a client request, the client) is chosen. */
export function useNextRequestId(disasterResponseId: number | undefined, clientId: number | null | undefined, enabled: boolean, vcnNumber?: string) {
  return useQuery({
    queryKey: [KEY, 'next-request-id', disasterResponseId, clientId ?? 'staff', vcnNumber ?? ''],
    enabled: enabled && !!disasterResponseId,
    // Always fetch the next free sequence; a cached value could already be taken.
    staleTime: 0,
    queryFn: async () =>
      (await apiClient.get<{ requestId: string }>('/lodging-requests/next-request-id', { params: { disasterResponseId, clientId: clientId ?? undefined, vcnNumber: vcnNumber || undefined } })).data.requestId,
  });
}

export function useCreateLodgingRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: CreateLodgingRequest) =>
      (await apiClient.post<LodgingRequest>('/lodging-requests', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateLodgingRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpdateLodgingRequest }) =>
      (await apiClient.put<LodgingRequest>(`/lodging-requests/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteLodgingRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => apiClient.delete(`/lodging-requests/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** The unsaved request a Cancel / Extend would create. */
export function useCancellationOrExtensionPreview() {
  return useMutation({
    mutationFn: async (dto: CreateCancellationOrExtension) =>
      (await apiClient.post<LodgingRequest>('/lodging-requests/cancellation-or-extension/preview', dto)).data,
  });
}

export function useCreateCancellationOrExtension() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: CreateCancellationOrExtension) =>
      (await apiClient.post<{ newRequest: LodgingRequest }>('/lodging-requests/cancellation-or-extension', dto)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: ['contracts'] });
    },
  });
}
