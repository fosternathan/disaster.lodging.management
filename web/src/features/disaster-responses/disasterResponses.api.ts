import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { DisasterResponse, UpsertDisasterResponse } from '../../api/types';

const KEY = 'disaster-responses';

export function useDisasterResponses() {
  return useQuery({
    queryKey: [KEY],
    queryFn: async () => (await apiClient.get<DisasterResponse[]>('/disaster-responses')).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useCreateDisasterResponse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: UpsertDisasterResponse) =>
      (await apiClient.post<DisasterResponse>('/disaster-responses', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateDisasterResponse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpsertDisasterResponse }) =>
      (await apiClient.put<DisasterResponse>(`/disaster-responses/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useSetFeatureFlag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, featureKey, isEnabled }: { id: number; featureKey: string; isEnabled: boolean }) =>
      (await apiClient.put<DisasterResponse>(`/disaster-responses/${id}/feature-flags`, { featureKey, isEnabled })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** The DR-only users assigned to a Disaster Response (sign-in emails). */
export function useDisasterResponseUsers(id: number) {
  return useQuery({
    queryKey: [KEY, id, 'users'],
    queryFn: async () => (await apiClient.get<{ emails: string[] }>(`/disaster-responses/${id}/users`)).data.emails,
  });
}

export function useSetDisasterResponseUsers() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, emails }: { id: number; emails: string[] }) =>
      (await apiClient.put<{ emails: string[] }>(`/disaster-responses/${id}/users`, { emails })).data.emails,
    // The grid's Users count comes from the list, so refresh all of it.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteDisasterResponse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => apiClient.delete(`/disaster-responses/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
