import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../api/client';

export const WELCOME_MESSAGE_KEY = 'welcomeMessage';

/** The message for the signed-in user's role; the API picks which one. */
export function useWelcomeMessage() {
  return useQuery({
    queryKey: [WELCOME_MESSAGE_KEY],
    queryFn: async () => (await apiClient.get<{ message: string }>('/welcome-message')).data.message,
  });
}
