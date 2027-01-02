import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import type { AppSetting } from '../../api/types';
import { SIGNING_KEY } from './contractTemplates.api';
import { WELCOME_MESSAGE_KEY } from '../welcome/welcome.api';

const KEY = 'appSettings';

/** Admin-only; the API returns 403 for everyone else, so callers should only enable this for admins. */
export function useAppSettings(enabled = true) {
  return useQuery({
    queryKey: [KEY],
    enabled,
    queryFn: async () => (await apiClient.get<AppSetting[]>('/settings')).data,
  });
}

/** Saves several settings in order (used by the Signing Provider editor). */
export function useUpdateAppSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (updates: { id: number; value: string }[]) => {
      for (const { id, value } of updates) await apiClient.put<AppSetting>(`/settings/${id}`, { value });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: [SIGNING_KEY] });
      queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    },
  });
}

export function useUpdateAppSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, value }: { id: number; value: string }) =>
      (await apiClient.put<AppSetting>(`/settings/${id}`, { value })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: [WELCOME_MESSAGE_KEY] });
      queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    },
  });
}
