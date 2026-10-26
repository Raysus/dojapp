import { jwtDecode } from 'jwt-decode';
import { setTheoryActor } from './theoryDraft';

let cachedToken: string | null = null;

export function getCachedToken(): string | null {
  return cachedToken;
}

export function setCachedToken(token: string | null): void {
  cachedToken = token;
  let actor: string | null = null;
  if (token) {
    try {
      const payload = jwtDecode<{ sub?: string }>(token);
      if (typeof payload.sub === 'string' && payload.sub) actor = payload.sub;
    } catch { /* Invalid tokens cannot own local drafts. */ }
  }
  setTheoryActor(actor);
}
