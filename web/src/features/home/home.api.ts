import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import type { HomeFigures } from '../../api/types';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';

/** The Home tile counts, worked out by the API so the screen does not download every list to count them. */
export function useHomeFigures() {
  return useQuery({
    queryKey: ['home-figures'],
    queryFn: async () => (await apiClient.get<HomeFigures>('/home/figures')).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}
