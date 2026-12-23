import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export interface DirectoryUser {
  displayName: string;
  email: string;
}

/** People from the Entra tenant (narrowed by the Requestor Groups setting). Only fetched when signed in through Entra. */
export function useRequestorDirectory(enabled: boolean) {
  return useQuery({
    queryKey: ['directory', 'requestors'],
    enabled,
    staleTime: 5 * 60_000,
    // On failure the form falls back to typed fields, so do not keep the person waiting on retries.
    retry: false,
    queryFn: async () => (await apiClient.get<DirectoryUser[]>('/directory/requestors')).data,
  });
}
