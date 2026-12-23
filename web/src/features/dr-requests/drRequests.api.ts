import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { LodgingRequestActionType, LodgingRequestStatus } from '../../api/types';

export interface DrDisasterResponse {
  id: number;
  droNumber: string;
  name: string;
  allowStaffRequests: boolean;
  allowClientRequests: boolean;
}

export interface DrClientOption {
  id: number;
  firstName: string;
  lastName: string;
}

export interface DrNewClient {
  firstName: string;
  lastName: string;
  rcCareCaseNumber: string | null;
  numberOfPeople: number;
  numberOfPets: number;
  petTypes: string | null;
  numberOfVehicles: number;
}

export interface DrRequestIntake {
  submitterName: string | null;
  submitterPhone: string | null;
  isNewClient: boolean | null;
  currentLocation: string | null;
  currentRoomNumber: string | null;
  desiredLocation: string | null;
  eventDate: string | null;
  eventReason: string | null;
  extensionDays: number | null;
  multiRoomReason: string | null;
  multiRoomSupportingReason: string | null;
  responderNames: string | null;
  groupActivity: string | null;
  newWorkLocation: string | null;
  nightsOrCheckOut: string | null;
  sleptLastNight: string | null;
  nightShift: boolean | null;
  airTravel: boolean | null;
  airport: string | null;
  flightDeparture: string | null;
}

export const EMPTY_INTAKE: DrRequestIntake = {
  submitterName: null,
  submitterPhone: null,
  isNewClient: null,
  currentLocation: null,
  currentRoomNumber: null,
  desiredLocation: null,
  eventDate: null,
  eventReason: null,
  extensionDays: null,
  multiRoomReason: null,
  multiRoomSupportingReason: null,
  responderNames: null,
  groupActivity: null,
  newWorkLocation: null,
  nightsOrCheckOut: null,
  sleptLastNight: null,
  nightShift: null,
  airTravel: null,
  airport: null,
  flightDeparture: null,
};

export interface SubmitDrRequest {
  disasterResponseId: number;
  isStaff: boolean;
  actionType: LodgingRequestActionType;
  clientId: number | null;
  newClient: DrNewClient | null;
  requestDate: string;
  numberOfRooms: number;
  needsAdaRoom: boolean;
  staffConferenceRoomsNeeded: number;
  lengthOfStayDays: number;
  notes: string | null;
  intake: DrRequestIntake;
}

export interface DrRequest {
  id: number;
  requestId: string;
  disasterResponseId: number;
  disasterResponseName: string | null;
  isStaff: boolean;
  clientName: string | null;
  actionType: LodgingRequestActionType;
  status: LodgingRequestStatus;
  requestDate: string;
  numberOfRooms: number;
  needsAdaRoom: boolean;
  lengthOfStayDays: number;
  notes: string | null;
  hotelName: string | null;
  submittedBy: string;
  submittedAtUtc: string;
  intake: DrRequestIntake | null;
}

const KEY = 'dr-requests';

export function useDrDisasterResponses() {
  return useQuery({
    queryKey: [KEY, 'disaster-responses'],
    queryFn: async () => (await apiClient.get<DrDisasterResponse[]>('/dr-requests/disaster-responses')).data,
  });
}

export function useDrClients(disasterResponseId: number | undefined) {
  return useQuery({
    queryKey: [KEY, 'clients', disasterResponseId],
    enabled: !!disasterResponseId,
    queryFn: async () => (await apiClient.get<DrClientOption[]>('/dr-requests/clients', { params: { disasterResponseId } })).data,
  });
}

export function useDrRequests() {
  return useQuery({
    queryKey: [KEY, 'list'],
    queryFn: async () => (await apiClient.get<DrRequest[]>('/dr-requests')).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useSubmitDrRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: SubmitDrRequest) => (await apiClient.post<DrRequest>('/dr-requests', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
