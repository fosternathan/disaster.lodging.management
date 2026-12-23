import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { ImportLogEntry, ImportOutcome } from '../../api/types';

/** Admins get every entry; a DR user gets only the entries for their assigned Disaster Responses. Newest first. */
export function useImportLog(enabled = true) {
  return useQuery({
    queryKey: ['importLog'],
    enabled,
    queryFn: async () => (await apiClient.get<ImportLogEntry[]>('/import-log')).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export const IMPORT_OUTCOME_LABELS: Record<ImportOutcome, string> = {
  Imported: 'Imported',
  Ignored: 'Ignored',
  DrNotFound: 'DR not found',
  DrNotOpen: 'DR not open',
  ImportNotEnabled: 'Import not enabled',
  OriginalNotFound: 'Original not found',
  Duplicate: 'Duplicate',
  Rejected: 'Rejected',
};

export const IMPORT_OUTCOME_COLORS: Record<ImportOutcome, 'success' | 'danger' | 'warning' | 'informative' | 'subtle'> = {
  Imported: 'success',
  Ignored: 'subtle',
  DrNotFound: 'danger',
  DrNotOpen: 'warning',
  ImportNotEnabled: 'warning',
  OriginalNotFound: 'danger',
  Duplicate: 'informative',
  Rejected: 'danger',
};
