import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { AuditLogEntry } from '../../api/types';

export type HistoryRecordType = 'client' | 'hotel' | 'lodging-request' | 'contract' | 'disaster-response';

/** One record's audit log entries (the newest 500), newest first. Contracts and Disaster Responses are Admin only. */
export function useRecordHistory(type: HistoryRecordType, id: number) {
  return useQuery({
    queryKey: ['record-history', type, id],
    queryFn: async () => (await apiClient.get<AuditLogEntry[]>(`/record-history/${type}/${id}`)).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}
