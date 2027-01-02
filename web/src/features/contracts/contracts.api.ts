import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import { GRID_REFRESH_INTERVAL_MS } from '../../app/queryClient';
import type { Contract, ContractAmendment, ContractDocument, ContractLink, ContractTemplateOptions, CreateContractAmendment, ReservationReport, SigningDocument, UpsertContract } from '../../api/types';

const KEY = 'contracts';

export interface AmendmentRequestIdPreview {
  requestId: string;
  templateRequestId: string;
}

export function usePreviewAmendmentRequestId() {
  return useMutation({
    mutationFn: async ({ contractId, lodgingRequestId, actionType }: {
      contractId: number;
      lodgingRequestId?: number;
      actionType: 'Extension' | 'Cancellation';
    }) => (await apiClient.get<AmendmentRequestIdPreview>(
      `/contracts/${contractId}/amendments/request-id-preview`,
      { params: { lodgingRequestId, actionType } },
    )).data,
  });
}

export function useContracts(disasterResponseId?: number) {
  return useQuery({
    queryKey: [KEY, disasterResponseId ?? 'all'],
    queryFn: async () =>
      (await apiClient.get<Contract[]>('/contracts', { params: { disasterResponseId } })).data,
    refetchInterval: GRID_REFRESH_INTERVAL_MS,
  });
}

export function useCreateContract() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (dto: UpsertContract) => (await apiClient.post<Contract>('/contracts', dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUpdateContract() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dto }: { id: number; dto: UpsertContract }) =>
      (await apiClient.put<Contract>(`/contracts/${id}`, dto)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** Replaces the full set of Lodging Requests attached to a Contract. */
export function useSetContractLodgingRequests() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, lodgingRequestIds }: { id: number; lodgingRequestIds: number[] }) =>
      (await apiClient.put<Contract>(`/contracts/${id}/lodging-requests`, { lodgingRequestIds })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: ['lodging-requests'] });
    },
  });
}

export function useDeleteContract() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => apiClient.delete(`/contracts/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useCreateContractAmendment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, dto }: { contractId: number; dto: CreateContractAmendment }) =>
      (await apiClient.post<Contract>(`/contracts/${contractId}/amendments`, dto)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: ['lodging-requests'] });
    },
  });
}

/** The new version an amendment would create, for editing before it is saved. Nothing is written. */
export function usePreviewContractAmendment() {
  return useMutation({
    mutationFn: async ({ contractId, dto }: { contractId: number; dto: CreateContractAmendment }) =>
      (await apiClient.post<Contract>(`/contracts/${contractId}/amendments/preview`, dto)).data,
  });
}

export function useUpdateContractAmendment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      contractId,
      amendmentId,
      changeDescription,
      startDate,
      endDate,
    }: {
      contractId: number;
      amendmentId: number;
      changeDescription: string;
      startDate: string;
      endDate: string;
    }) => (await apiClient.put<ContractAmendment>(`/contracts/${contractId}/amendments/${amendmentId}`, { changeDescription, startDate, endDate })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteContractAmendment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, amendmentId }: { contractId: number; amendmentId: number }) =>
      apiClient.delete(`/contracts/${contractId}/amendments/${amendmentId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useUploadContractDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, file, adminOnly = false, category }: { contractId: number; file: File; adminOnly?: boolean; category?: string }) => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('adminOnly', String(adminOnly));
      if (category) formData.append('category', category);
      return (await apiClient.post<ContractDocument>(`/contracts/${contractId}/documents`, formData, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useSetDocumentAdminOnly() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, documentId, adminOnly }: { contractId: number; documentId: number; adminOnly: boolean }) =>
      apiClient.put(`/contracts/${contractId}/documents/${documentId}/admin-only`, { adminOnly }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useSetLinkAdminOnly() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, linkId, adminOnly }: { contractId: number; linkId: number; adminOnly: boolean }) =>
      apiClient.put(`/contracts/${contractId}/links/${linkId}/admin-only`, { adminOnly }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** Records both signed dates, or clears them when `dates` is null. */
export function useSetSignedDates() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dates }: { id: number; dates: { hotelSignedDate: string; redCrossSignedDate: string } | null }) =>
      dates ? apiClient.put(`/contracts/${id}/signed-dates`, dates) : apiClient.delete(`/contracts/${id}/signed-dates`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDuplicateContract() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, startDate }: { id: number; startDate: string }) =>
      (await apiClient.post<Contract>(`/contracts/${id}/duplicate`, { startDate })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [KEY] });
      queryClient.invalidateQueries({ queryKey: ['lodging-requests'] });
    },
  });
}

export function useDeleteContractDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, documentId }: { contractId: number; documentId: number }) =>
      apiClient.delete(`/contracts/${contractId}/documents/${documentId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/**
 * Downloads a document through the API client so the request carries the sign-in token (a plain link can't send it,
 * and the download endpoint requires an authenticated user), then saves it under its own file name.
 */
export function useDownloadContractDocument() {
  return useMutation({
    mutationFn: async ({ contractId, documentId, fileName }: { contractId: number; documentId: number; fileName: string }) => {
      const { data } = await apiClient.get<Blob>(`/contracts/${contractId}/documents/${documentId}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    },
  });
}

export function useCreateContractLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, name, url, adminOnly = false }: { contractId: number; name: string; url: string; adminOnly?: boolean }) =>
      (await apiClient.post<ContractLink>(`/contracts/${contractId}/links`, { name, url, adminOnly })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export function useDeleteContractLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, linkId }: { contractId: number; linkId: number }) =>
      apiClient.delete(`/contracts/${contractId}/links/${linkId}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** The data behind a Contract's Reservation Report; only fetched while `enabled` (i.e. the report dialog is open). */
export function useReservationReport(contractPk: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [KEY, 'reservation-report', contractPk],
    enabled: enabled && contractPk != null,
    queryFn: async () => (await apiClient.get<ReservationReport>(`/contracts/${contractPk}/reservation-report`)).data,
  });
}

/** Emails the generated report PDF to the "DR Res Email To" setting. */
export function useEmailReservationReport() {
  const queryClient = useQueryClient();
  return useMutation({
    // Sending completes the Contract's fulfilled Lodging Requests.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lodging-requests'] }),
    mutationFn: async ({ contractPk, file }: { contractPk: number; file: File }) => {
      const formData = new FormData();
      formData.append('file', file);
      await apiClient.post(`/contracts/${contractPk}/reservation-report/email`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
    },
  });
}

/**
 * Admin-only. Creates the contract's document in the signing tool (PandaDoc or DocuSign) from a template and adds an admin-only
 * link to it on the contract. Uses the template set up in Settings that fits the contract unless `contractTemplateId` is given.
 */
export function useCreateSigningDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ contractId, contractTemplateId, notes }: { contractId: number; contractTemplateId?: number; notes?: string }) =>
      (await apiClient.post<SigningDocument>(`/contracts/${contractId}/signing-document`, { contractTemplateId, notes })).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

/** Admin-only. The templates this contract's document can be created from, and the one that fits it. */
export function useContractSigningTemplates(contractId: number | undefined) {
  return useQuery({
    queryKey: ['contractSigningTemplates', contractId],
    enabled: contractId !== undefined,
    staleTime: 0,
    queryFn: async () => (await apiClient.get<ContractTemplateOptions>(`/contracts/${contractId}/signing-templates`)).data,
  });
}

/** Admin-only, one click: detaches the signing document (and its admin-only link) from the contract so a new one can be generated. */
export function useRemoveSigningDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (contractId: number) => apiClient.delete(`/contracts/${contractId}/signing-document`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export interface RefreshSigningStatusResult {
  checked: number;
  skipped: number;
  failed: number;
}

/**
 * Asks the API to read each contract's current signing status and save it. Contracts with no document, and those whose
 * document is already completed, are skipped by the API. Refreshes the grid afterwards so the new statuses show.
 */
export function useRefreshSigningStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => (await apiClient.post<RefreshSigningStatusResult>('/contracts/refresh-signing-status')).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}
