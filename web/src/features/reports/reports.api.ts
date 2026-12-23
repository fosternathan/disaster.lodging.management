import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import type { Report, UpsertReport } from '../../api/types';

const KEY = 'reports';

/** All reports in display order. Pass `enabled = false` to skip the request (e.g. for DR-only users). */
export function useReports(enabled = true) {
  return useQuery({
    queryKey: [KEY],
    enabled,
    queryFn: async () => (await apiClient.get<Report[]>('/reports')).data,
  });
}

export function useCreateReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: UpsertReport) => (await apiClient.post<Report>('/reports', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpsertReport }) => (await apiClient.put<Report>(`/reports/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      await apiClient.delete(`/reports/${id}`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** Saves a new display order. The list updates immediately and is restored from the server if the save fails. */
export function useReorderReports() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: number[]) => (await apiClient.put<Report[]>('/reports/order', { ids })).data,
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: [KEY] });
      queryClient.setQueryData<Report[]>([KEY], (current) =>
        current ? ids.map((id, i) => ({ ...current.find((r) => r.id === id)!, sortOrder: i + 1 })) : current,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
