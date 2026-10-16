import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { ClassPlan } from '../services/lessonPlans.service';

export const ATTENDANCE_DRAFTS_CHANGED = 'dojirapp:attendance-drafts-changed';

export type AttendanceBaseline = { present: boolean; late?: boolean };
export type AttendanceDraftItem = {
  userId: string;
  name: string;
  present: boolean;
  late?: boolean;
  participation?: "ACTIVE" | "PENDING_CONSENTS" | "SUSPENDED";
  version?: number | null;
  baseline?: AttendanceBaseline;
};

export type AttendanceDraft = {
  dojoId: string;
  date: string;
  /** Class of the weekly schedule; empty or missing for the day-wide list. */
  slotId?: string;
  items: AttendanceDraftItem[];
  updatedAt: string;
  pendingSync: boolean;
};

function draftPrefix(dojoId: string) {
  return `attendance_draft:${dojoId}:`;
}

function draftKey(dojoId: string, date: string, slotId?: string) {
  return slotId ? `attendance_draft:${dojoId}:${date}:${slotId}` : `attendance_draft:${dojoId}:${date}`;
}

const draftWrites = new Map<string, Promise<unknown>>();

function writeDraft<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = draftWrites.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(async () => {
    if (navigator.locks) return await navigator.locks.request(`dojirapp:draft:${key}`, async () => await operation());
    return await operation();
  });
  draftWrites.set(key, next);
  void next.finally(() => {
    if (draftWrites.get(key) === next) draftWrites.delete(key);
  }).catch(() => undefined);
  return next;
}

async function getRaw(key: string): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    const { value } = await Preferences.get({ key });
    return value;
  }
  return localStorage.getItem(key);
}

async function setRaw(key: string, value: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Preferences.set({ key, value });
    return;
  }
  localStorage.setItem(key, value);
}

async function removeRaw(key: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await Preferences.remove({ key });
    return;
  }
  localStorage.removeItem(key);
}

export async function loadAttendanceDraft(
  dojoId: string,
  date: string,
  slotId?: string,
): Promise<AttendanceDraft | null> {
  const raw = await getRaw(draftKey(dojoId, date, slotId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AttendanceDraft;
  } catch {
    return null;
  }
}

/** Lists unsynced attendance across dates and classes for the current dojo. */
export async function listPendingAttendanceDrafts(dojoId: string): Promise<AttendanceDraft[]> {
  let keys: string[];
  if (Capacitor.isNativePlatform()) {
    const result = await Preferences.keys();
    keys = result.keys.filter(key => key.startsWith(draftPrefix(dojoId)));
  } else {
    keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
      .filter((key): key is string => key?.startsWith(draftPrefix(dojoId)) ?? false);
  }

  const drafts = await Promise.all(keys.map(async key => {
    const raw = await getRaw(key);
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as AttendanceDraft;
      if (
        value?.dojoId !== dojoId ||
        !value.pendingSync ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value.date) ||
        !Array.isArray(value.items) ||
        !value.items.length
      ) return null;
      return value;
    } catch {
      return null;
    }
  }));
  return drafts.filter((draft): draft is AttendanceDraft => Boolean(draft))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.slotId ?? '').localeCompare(b.slotId ?? ''));
}

export async function saveAttendanceDraft(draft: AttendanceDraft): Promise<void> {
  const key = draftKey(draft.dojoId, draft.date, draft.slotId);
  const value = JSON.stringify(draft);
  await writeDraft(key, () => setRaw(key, value));
  window.dispatchEvent(new Event(ATTENDANCE_DRAFTS_CHANGED));
}

export async function clearAttendanceDraft(dojoId: string, date: string, slotId?: string): Promise<void> {
  const key = draftKey(dojoId, date, slotId);
  await writeDraft(key, () => removeRaw(key));
  window.dispatchEvent(new Event(ATTENDANCE_DRAFTS_CHANGED));
}

/** Acknowledges only the exact snapshot accepted by the server, preserving later edits. */
export async function clearSyncedAttendanceDraft(draft: AttendanceDraft): Promise<boolean> {
  const key = draftKey(draft.dojoId, draft.date, draft.slotId);
  const expected = JSON.stringify(draft);
  return writeDraft(key, async () => {
    if (await getRaw(key) !== expected) return false;
    await removeRaw(key);
    window.dispatchEvent(new Event(ATTENDANCE_DRAFTS_CHANGED));
    return true;
  });
}

export async function replaceAttendanceDraft(original: AttendanceDraft, next: AttendanceDraft): Promise<boolean> {
  const key = draftKey(original.dojoId, original.date, original.slotId);
  return writeDraft(key, async () => {
    if (await getRaw(key) !== JSON.stringify(original)) return false;
    await setRaw(key, JSON.stringify(next));
    window.dispatchEvent(new Event(ATTENDANCE_DRAFTS_CHANGED));
    return true;
  });
}

/** Rebase only later local edits against a successful upload from this same queue. */
export async function rebaseAttendanceDraft(original: AttendanceDraft, confirmed: AttendanceDraftItem[]): Promise<void> {
  const key = draftKey(original.dojoId, original.date, original.slotId);
  await writeDraft(key, async () => {
    const raw = await getRaw(key);
    if (!raw || raw === JSON.stringify(original)) return;
    const newer = JSON.parse(raw) as AttendanceDraft;
    const byId = new Map(confirmed.map(row => [row.userId, row]));
    const originalById = new Map(original.items.map(row => [row.userId, row]));
    newer.items = newer.items.map(row => {
      const saved = byId.get(row.userId);
      return saved && row.version === originalById.get(row.userId)?.version
        ? { ...row, version: saved.version, baseline: { present: saved.present, late: saved.late } } : row;
    });
    await setRaw(key, JSON.stringify(newer));
    window.dispatchEvent(new Event(ATTENDANCE_DRAFTS_CHANGED));
  });
}

/** Safety data travels with the roster so the tatami shows it without internet. */
export type AttendanceRosterStudent = {
  userId: string;
  name: string;
  participation?: "ACTIVE" | "PENDING_CONSENTS" | "SUSPENDED";
  medicalNotes?: string | null;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
};

export type CachedAttendanceRow = AttendanceRosterStudent & {
  present: boolean;
  late?: boolean;
  regular?: boolean;
  justified?: boolean;
  makeup?: boolean;
  version?: number | null;
  baseline?: AttendanceBaseline;
};

export type AttendanceSessionCache = {
  dojoId: string;
  date: string;
  slotId: string;
  items: CachedAttendanceRow[];
  savedAt: string;
  classPlan?: ClassPlan | null;
};

export type PreparedAttendanceDay = {
  dojoId: string;
  date: string;
  savedAt: string;
  slots: CachedClassSlot[];
  sessions: AttendanceSessionCache[];
};

const sessionKey = (dojoId: string, date: string, slotId: string) =>
  `attendance_session:${dojoId}:${date}:${slotId}`;
const preparedDayKey = (dojoId: string, date: string) => `attendance_prepared:${dojoId}:${date}`;

export async function savePreparedAttendanceDay(day: PreparedAttendanceDay): Promise<void> {
  // One write: a failed preparation cannot publish a partially downloaded day.
  await setRaw(preparedDayKey(day.dojoId, day.date), JSON.stringify(day));
}

export async function loadPreparedAttendanceDay(dojoId: string, date: string): Promise<PreparedAttendanceDay | null> {
  const raw = await getRaw(preparedDayKey(dojoId, date));
  if (!raw) return null;
  try {
    const day = JSON.parse(raw) as PreparedAttendanceDay;
    return day?.dojoId === dojoId && day.date === date && Array.isArray(day.sessions) && Array.isArray(day.slots)
      ? day : null;
  } catch {
    return null;
  }
}

export async function loadAttendanceSession(dojoId: string, date: string, slotId = ''): Promise<AttendanceSessionCache | null> {
  const prepared = (await loadPreparedAttendanceDay(dojoId, date))?.sessions.find(session => session.slotId === slotId) ?? null;
  const raw = await getRaw(sessionKey(dojoId, date, slotId));
  try {
    const session = raw ? JSON.parse(raw) as AttendanceSessionCache : null;
    if (!session || session.dojoId !== dojoId || session.date !== date || session.slotId !== slotId || !Array.isArray(session.items)) return prepared;
    return prepared && prepared.savedAt > session.savedAt ? prepared : session;
  } catch {
    return prepared;
  }
}

export async function saveAttendanceSession(session: AttendanceSessionCache): Promise<void> {
  const previous = await loadAttendanceSession(session.dojoId, session.date, session.slotId);
  await setRaw(sessionKey(session.dojoId, session.date, session.slotId), JSON.stringify({
    ...session,
    classPlan: session.classPlan === undefined ? previous?.classPlan : session.classPlan,
  }));
}

export async function rememberSyncedAttendance(draft: AttendanceDraft): Promise<void> {
  const previous = await loadAttendanceSession(draft.dojoId, draft.date, draft.slotId);
  const roster = await loadAttendanceRoster(draft.dojoId);
  const safety = new Map([...(roster ?? []), ...(previous?.items ?? [])].map(item => [item.userId, item]));
  await saveAttendanceSession({
    dojoId: draft.dojoId, date: draft.date, slotId: draft.slotId ?? '',
    items: draft.items.map(item => ({ ...safety.get(item.userId), ...item })),
    savedAt: new Date().toISOString(),
  });
}

function rosterKey(dojoId: string) {
  return `attendance_roster:${dojoId}`;
}

export async function saveAttendanceRoster(
  dojoId: string,
  items: AttendanceRosterStudent[],
): Promise<void> {
  const unique = new Map<string, AttendanceRosterStudent>();
  for (const item of items) {
    if (!item.userId || !item.name) continue;
    unique.set(item.userId, {
      userId: item.userId,
      name: item.name,
      participation: item.participation,
      medicalNotes: item.medicalNotes ?? null,
      emergencyName: item.emergencyName ?? null,
      emergencyPhone: item.emergencyPhone ?? null,
    });
  }
  if (!unique.size) return;
  await setRaw(
    rosterKey(dojoId),
    JSON.stringify({
      dojoId,
      items: [...unique.values()],
      savedAt: new Date().toISOString(),
    }),
  );
}

export async function loadAttendanceRoster(
  dojoId: string,
): Promise<AttendanceRosterStudent[] | null> {
  const raw = await getRaw(rosterKey(dojoId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { items?: AttendanceRosterStudent[] };
    if (!Array.isArray(parsed.items)) return null;
    const items = parsed.items.filter(item => item?.userId && item?.name);
    return items.length ? items : null;
  } catch {
    return null;
  }
}

export type CachedClassSlot = {
  id: string;
  weekday: number;
  startTime: string;
  endTime: string | null;
  name: string;
  studentIds?: string[];
  rosterConfigured?: boolean;
};

function scheduleKey(dojoId: string) {
  return `attendance_schedule:${dojoId}`;
}

export async function saveScheduleCache(dojoId: string, slots: CachedClassSlot[]): Promise<void> {
  await setRaw(
    scheduleKey(dojoId),
    JSON.stringify(
      slots.map(({ id, weekday, startTime, endTime, name, studentIds, rosterConfigured }) => ({ id, weekday, startTime, endTime, name, studentIds, rosterConfigured })),
    ),
  );
}

export async function loadScheduleCache(dojoId: string): Promise<CachedClassSlot[]> {
  const raw = await getRaw(scheduleKey(dojoId));
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as CachedClassSlot[];
    return Array.isArray(parsed)
      ? parsed.filter(s => s?.id && s?.name && Array.isArray(s.studentIds) && typeof s.rosterConfigured === 'boolean')
      : [];
  } catch {
    return [];
  }
}
