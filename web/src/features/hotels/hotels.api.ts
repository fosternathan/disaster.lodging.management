import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { Hotel, UpsertHotel } from '../../api/types';

const KEY = 'hotels';

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  addressType: string | null;
  boundingBoxSouth: number | null;
  boundingBoxNorth: number | null;
  boundingBoxWest: number | null;
  boundingBoxEast: number | null;
}

export function useGeocodeSearch() {
  return useMutation({
    mutationFn: async (query: string) =>
      (await apiClient.get<GeocodeResult>('/hotels/geocode', { params: { query } })).data,
  });
}

export function useHotels() {
  return useQuery({
    queryKey: [KEY],
    queryFn: async () => (await apiClient.get<Hotel[]>('/hotels')).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useCreateHotel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: UpsertHotel) => (await apiClient.post<Hotel>('/hotels', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateHotel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpsertHotel }) =>
      (await apiClient.put<Hotel>(`/hotels/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteHotel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => apiClient.delete(`/hotels/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
