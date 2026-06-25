/**
 * Simple auth token management using localStorage.
 */

const TOKEN_KEY = 'ranxinview_token';
const EXPIRES_KEY = 'ranxinview_token_expires';

export function getToken(): string | null {
  const token = localStorage.getItem(TOKEN_KEY);
  const expires = localStorage.getItem(EXPIRES_KEY);
  if (!token || !expires) return null;

  // Check if token has expired
  if (Date.now() / 1000 > Number(expires)) {
    clearToken();
    return null;
  }

  return token;
}

export function setToken(token: string, expiresAt: number): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EXPIRES_KEY, String(expiresAt));
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EXPIRES_KEY);
}

export function isLoggedIn(): boolean {
  return getToken() !== null;
}
