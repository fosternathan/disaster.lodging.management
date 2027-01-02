import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../api/client';
import type { ContractTemplate, SigningProviderStatus, SigningTemplateField, SigningTemplateItem, SigningValue, UpsertContractTemplate } from '../../api/types';

/** Everything read from a signing tool starts with this key, so a changed sign-in or template reloads it. */
export const SIGNING_KEY = 'signing';
const TEMPLATES_KEY = 'contractTemplates';

/** What each signing tool still needs before it can create documents. Admin-only, like everything here. */
export function useSigningProviders() {
  return useQuery({
    queryKey: [SIGNING_KEY, 'providers'],
    queryFn: async () => (await apiClient.get<SigningProviderStatus[]>('/signing/providers')).data,
  });
}

/** The app values a template field can be mapped to. */
export function useSigningValues() {
  return useQuery({
    queryKey: [SIGNING_KEY, 'values'],
    queryFn: async () => (await apiClient.get<SigningValue[]>('/signing/values')).data,
  });
}

/** The templates in the signing tool's own account. */
export function useSigningTemplates(provider: string) {
  return useQuery({
    queryKey: [SIGNING_KEY, 'templates', provider],
    retry: false,
    queryFn: async () => (await apiClient.get<SigningTemplateItem[]>('/signing/templates', { params: { provider } })).data,
  });
}

/** The fields and variables of one template in the signing tool. */
export function useSigningTemplateFields(provider: string, templateId: string) {
  return useQuery({
    queryKey: [SIGNING_KEY, 'fields', provider, templateId],
    enabled: templateId !== '',
    retry: false,
    queryFn: async () =>
      (await apiClient.get<SigningTemplateField[]>(`/signing/templates/${encodeURIComponent(templateId)}/fields`, { params: { provider } })).data,
  });
}

/** The templates set up in the app for one signing tool. */
export function useContractTemplates(provider: string) {
  return useQuery({
    queryKey: [TEMPLATES_KEY, provider],
    queryFn: async () => (await apiClient.get<ContractTemplate[]>('/contract-templates', { params: { provider } })).data,
  });
}

function useTemplatesChanged() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of [TEMPLATES_KEY, 'contractSigningTemplates', 'auditLogs']) queryClient.invalidateQueries({ queryKey: [key] });
    queryClient.invalidateQueries({ queryKey: [SIGNING_KEY, 'providers'] });
  };
}

/** Adds the template, or saves it when `id` is given. */
export function useSaveContractTemplate() {
  const onSuccess = useTemplatesChanged();
  return useMutation({
    mutationFn: async ({ id, template }: { id?: number; template: UpsertContractTemplate }) =>
      (id === undefined
        ? await apiClient.post<ContractTemplate>('/contract-templates', template)
        : await apiClient.put<ContractTemplate>(`/contract-templates/${id}`, template)).data,
    onSuccess,
  });
}

export function useDeleteContractTemplate() {
  const onSuccess = useTemplatesChanged();
  return useMutation({ mutationFn: async (id: number) => apiClient.delete(`/contract-templates/${id}`), onSuccess });
}
