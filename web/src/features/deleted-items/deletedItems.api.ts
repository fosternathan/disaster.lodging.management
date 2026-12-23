import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

const KEY = 'deleted-items';

/** A deleted contract, hotel, client or lodging request that an admin can restore. */
export interface DeletedItem {
  type: 'contract' | 'hotel' | 'client' | 'lodging-request';
  id: number;
  label: string;
  hiddenAtUtc: string | null;
  hiddenBy: string | null;
}

export const DELETED_TYPE_LABELS: Record<DeletedItem['type'], string> = {
  contract: 'Contract',
  hotel: 'Hotel',
  client: 'Client',
  'lodging-request': 'Lodging Request',
};

/** Admin only: the API answers 403 for everyone else, so only enable this for admins. */
export function useDeletedItems(enabled = true) {
  return useQuery({
    queryKey: [KEY],
    enabled,
    queryFn: async () => (await apiClient.get<DeletedItem[]>('/deleted-items')).data,
  });
}

/** Brings a deleted item back. Restoring a contract whose number and version are now in use fails with the reason. */
export function useRestoreDeletedItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (item: DeletedItem) => {
      await apiClient.post(`/deleted-items/${item.type}/${item.id}/restore`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
