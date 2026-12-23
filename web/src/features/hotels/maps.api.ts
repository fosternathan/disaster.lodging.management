import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

interface MapsConfig {
  subscriptionKey: string | null;
}

/** The Azure Maps key the browser needs to load map tiles (served by the API so it isn't in the web build). */
export function useMapsConfig() {
  return useQuery({
    queryKey: ['maps-config'],
    queryFn: async () => (await apiClient.get<MapsConfig>('/maps/config')).data,
    staleTime: Infinity,
  });
}
