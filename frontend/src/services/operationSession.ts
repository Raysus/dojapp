import { jwtDecode } from 'jwt-decode';
import { api } from '../api/axios';
import { getCachedToken } from '../platform/token';

export function currentOperationActor() {
  try { return jwtDecode<{ sub: string }>(getCachedToken() ?? '').sub; } catch { return null; }
}
/** Uses the normal refresh flow, then pins a mutation to the original account. */
export async function operationToken(actorId: string) {
  if (currentOperationActor() !== actorId) throw new Error('Abre la misma cuenta para enviar estos registros.');
  const session = jwtDecode<{ exp?: number }>(getCachedToken()!);
  if (session.exp && session.exp * 1000 <= Date.now()) await api.get('/users/me');
  if (currentOperationActor() !== actorId) throw new Error('La cuenta cambió. Tus registros siguen guardados.');
  return getCachedToken()!;
}
