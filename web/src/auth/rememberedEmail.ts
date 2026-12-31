/**
 * The email address that "Remember my email address" fills in on the sign-in page. It only saves typing: it holds no session or
 * code, so it never signs anyone in. Kept in localStorage because nobody is signed in yet when it is needed.
 */
const REMEMBERED_EMAIL_KEY = 'lodgingops.rememberedEmail';

/** The remembered address, or an empty string when there is none or the browser blocks storage. */
export function getRememberedEmail(): string {
  try {
    return localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Remembers the address, or forgets the remembered one when given null. */
export function setRememberedEmail(email: string | null): void {
  try {
    if (email) localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
  } catch {
    // Storage is blocked: the address is typed next time, and signing in still works.
  }
}
