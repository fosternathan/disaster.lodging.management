import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { Client, RoomNumberHistoryEntry, UpsertClient } from '../../api/types';

const KEY = 'clients';

export function useClients(disasterResponseId?: number) {
  return useQuery({
    queryKey: [KEY, disasterResponseId ?? 'all'],
    queryFn: async () =>
      (await apiClient.get<Client[]>('/clients', { params: { disasterResponseId } })).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useCreateClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: UpsertClient) => (await apiClient.post<Client>('/clients', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpsertClient }) =>
      (await apiClient.put<Client>(`/clients/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteClient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => apiClient.delete(`/clients/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** The Client's room number history (audit log for that one field), newest first. Refreshes when the Client is saved. */
export function useClientRoomHistory(clientId: number | undefined) {
  return useQuery({
    enabled: !!clientId,
    queryKey: [KEY, 'roomHistory', clientId],
    queryFn: async () => (await apiClient.get<RoomNumberHistoryEntry[]>(`/clients/${clientId}/room-history`)).data,
  });
}
