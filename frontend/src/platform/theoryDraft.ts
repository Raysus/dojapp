import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { TheoryStudent } from '../services/examTheory.service';

let activeActor: string | null = null;
let actorEpoch = 0;
export function setTheoryActor(actor: string | null) {
  if (activeActor !== actor) {
    activeActor = actor;
    actorEpoch += 1;
  }
}
const PREFIX = 'dojirapp:theory:';
const writes = new Map<string, Promise<void>>();
const keyOf = (actor: string, dojo: string, student: string, item: string) =>
  `${PREFIX}${encodeURIComponent(actor)}:${encodeURIComponent(dojo)}:${encodeURIComponent(student)}:${item}`;
async function read(key: string): Promise<unknown> {
  const raw = Capacitor.isNativePlatform() ? (await Preferences.get({ key })).value : localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}
async function remove(key: string) {
  if (Capacitor.isNativePlatform()) await Preferences.remove({ key });
  else localStorage.removeItem(key);
}
async function write(actor: string, key: string, value: unknown) {
  const epoch = actorEpoch;
  if (activeActor !== actor) return;
  const next = (writes.get(key) ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      if (activeActor !== actor || actorEpoch !== epoch) return;
      if (Capacitor.isNativePlatform()) await Preferences.set({ key, value: JSON.stringify(value) });
      else localStorage.setItem(key, JSON.stringify(value));
    });
  writes.set(key, next);
  try {
    await next;
  } finally {
    if (writes.get(key) === next) writes.delete(key);
  }
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function validWorkspace(value: unknown): value is TheoryStudent {
  if (!record(value) || typeof value.canAnswer !== 'boolean' || typeof value.staff !== 'boolean' || !Array.isArray(value.calls)) return false;
  return value.calls.every(call => {
    if (!record(call) || typeof call.id !== 'string' || call.status !== 'PENDING' || typeof call.required !== 'boolean' || !Array.isArray(call.attempts)) return false;
    if (call.deadline !== null && (typeof call.deadline !== 'string' || !Number.isFinite(Date.parse(call.deadline)))) return false;
    const q = call.questionnaire;
    if (q !== null && (!record(q) || typeof q.title !== 'string' || typeof q.minimumPercent !== 'number' || typeof q.maxAttempts !== 'number' || !Array.isArray(q.questions) || !q.questions.every(question => record(question) && typeof question.id === 'string' && typeof question.text === 'string' && Array.isArray(question.options) && question.options.every(option => typeof option === 'string')))) return false;
    return call.attempts.every(attempt => record(attempt) && typeof attempt.id === 'string' && typeof attempt.number === 'number' && record(attempt.answers) && Object.values(attempt.answers).every(answer => Number.isInteger(answer) && Number(answer) >= 0 && Number(answer) < 6) && typeof attempt.updatedAt === 'string' && Number.isFinite(Date.parse(attempt.updatedAt)));
  });
}
async function current(key: string): Promise<Record<string, unknown> | null> {
  const value = await read(key);
  if (!record(value) || typeof value.expiresAt !== 'number' || value.expiresAt <= Date.now()) {
    await remove(key);
    return null;
  }
  return value;
}
export async function saveTheoryWorkspace(actor: string, dojo: string, student: string, data: TheoryStudent) {
  // Only pending calls from the authorized response are cached; the API omits answer keys.
  const snapshot = { ...data, calls: data.calls.filter((call) => call.status === 'PENDING') };
  await write(actor, keyOf(actor, dojo, student, 'workspace'), {
    expiresAt: Date.now() + 7 * 86400000,
    data: snapshot,
  });
}
export async function loadTheoryWorkspace(actor: string, dojo: string, student: string): Promise<TheoryStudent | null> {
  if (actor !== activeActor) return null;
  const epoch = actorEpoch;
  const value = await current(keyOf(actor, dojo, student, 'workspace'));
  if (actor !== activeActor || epoch !== actorEpoch) return null;
  return value && validWorkspace(value.data) ? value.data : null;
}
export type LocalTheoryDraft = { answers: Record<string, number>; version: string };
export async function saveLocalTheoryDraft(
  actor: string,
  dojo: string,
  student: string,
  attempt: string,
  draft: LocalTheoryDraft,
) {
  await write(actor, keyOf(actor, dojo, student, attempt), { ...draft, expiresAt: Date.now() + 7 * 86400000 });
}
export async function loadLocalTheoryDraft(
  actor: string,
  dojo: string,
  student: string,
  attempt: string,
): Promise<LocalTheoryDraft | null> {
  if (actor !== activeActor) return null;
  const epoch = actorEpoch;
  const value = await current(keyOf(actor, dojo, student, attempt));
  if (actor !== activeActor || epoch !== actorEpoch) return null;
  if (
    !value ||
    !record(value.answers) ||
    typeof value.version !== 'string' ||
    !Number.isFinite(Date.parse(value.version)) ||
    !Object.values(value.answers).every((v) => Number.isInteger(v) && Number(v) >= 0 && Number(v) < 6)
  )
    return null;
  return { answers: value.answers as Record<string, number>, version: value.version };
}
export async function clearLocalTheoryDraft(actor: string, dojo: string, student: string, attempt: string) {
  const key = keyOf(actor, dojo, student, attempt);
  await writes.get(key)?.catch(() => undefined);
  await remove(key);
}
export async function clearTheoryWorkspaces() {
  actorEpoch += 1;
  await Promise.allSettled(writes.values());
  const keys = Capacitor.isNativePlatform() ? (await Preferences.keys()).keys : Object.keys(localStorage);
  await Promise.all(keys.filter((key) => key.startsWith(PREFIX)).map(remove));
}
