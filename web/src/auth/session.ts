/**
 * Where the emailed-code sign-in keeps its session token: per browser tab (sessionStorage), so it is forgotten when the tab
 * closes. The server ends a session after its lifetime (8 hours) or on sign-out, whichever comes first.
 */
const SESSION_KEY = 'lodgingops.session';

/** Fired on window when the API rejects the session (expired, revoked or the user was deactivated). */
export const SESSION_EXPIRED_EVENT = 'lodgingops:session-expired';

export function getSessionToken(): string | null {
  // An earlier version could keep the token in localStorage ("Remember me"); drop one left behind instead of using it.
  localStorage.removeItem(SESSION_KEY);
  return sessionStorage.getItem(SESSION_KEY);
}

export function setSessionToken(token: string): void {
  sessionStorage.setItem(SESSION_KEY, token);
}

export function clearSessionToken(): void {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}
