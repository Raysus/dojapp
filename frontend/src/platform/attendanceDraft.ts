import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

export type AttendanceDraftItem = { userId: string; name: string; present: boolean; late?: boolean };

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
  const next = previous.catch(() => undefined).then(operation);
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
}

export async function clearAttendanceDraft(dojoId: string, date: string, slotId?: string): Promise<void> {
  const key = draftKey(dojoId, date, slotId);
  await writeDraft(key, () => removeRaw(key));
}

/** Acknowledges only the exact snapshot accepted by the server, preserving later edits. */
export async function clearSyncedAttendanceDraft(draft: AttendanceDraft): Promise<boolean> {
  const key = draftKey(draft.dojoId, draft.date, draft.slotId);
  const expected = JSON.stringify(draft);
  return writeDraft(key, async () => {
    if (await getRaw(key) !== expected) return false;
    await removeRaw(key);
    return true;
  });
}

/** Safety data travels with the roster so the tatami shows it without internet. */
export type AttendanceRosterStudent = {
  userId: string;
  name: string;
  medicalNotes?: string | null;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
};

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
