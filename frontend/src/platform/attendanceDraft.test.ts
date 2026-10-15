import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadAttendanceDraft,
  listPendingAttendanceDrafts,
  clearSyncedAttendanceDraft,
  loadAttendanceSession,
  saveAttendanceSession,
  rememberSyncedAttendance,
  rebaseAttendanceDraft,
  loadAttendanceRoster,
  loadScheduleCache,
  saveAttendanceDraft,
  saveAttendanceRoster,
  saveScheduleCache,
} from './attendanceDraft';

describe('attendance roster', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keeps the class list after the page was opened online', async () => {
    await saveAttendanceRoster('dojo-1', [
      { userId: 'a', name: 'Ana' },
      { userId: 'a', name: 'Ana' },
      { userId: 'b', name: 'Bruno', medicalNotes: 'Asma', emergencyPhone: '+56911112222' },
    ]);
    await expect(loadAttendanceRoster('dojo-1')).resolves.toEqual([
      { userId: 'a', name: 'Ana', medicalNotes: null, emergencyName: null, emergencyPhone: null },
      {
        userId: 'b',
        name: 'Bruno',
        medicalNotes: 'Asma',
        emergencyName: null,
        emergencyPhone: '+56911112222',
      },
    ]);
    await expect(loadAttendanceRoster('otro')).resolves.toBeNull();
  });

  it('keeps one draft per class of the same day', async () => {
    const base = { dojoId: 'dojo-1', date: '2026-09-29', updatedAt: '', pendingSync: true };
    await saveAttendanceDraft({ ...base, slotId: 'kids', items: [{ userId: 'a', name: 'Ana', present: true }] });
    await saveAttendanceDraft({ ...base, items: [{ userId: 'b', name: 'Bruno', present: true }] });

    expect((await loadAttendanceDraft('dojo-1', '2026-09-29', 'kids'))?.items[0].userId).toBe('a');
    expect((await loadAttendanceDraft('dojo-1', '2026-09-29'))?.items[0].userId).toBe('b');
    expect(await loadAttendanceDraft('dojo-1', '2026-09-29', 'adults')).toBeNull();
  });

  it('lists pending drafts across dates and classes for only the selected dojo', async () => {
    const draft = (date: string, slotId?: string, pendingSync = true) => ({
      dojoId: 'dojo-1', date, slotId, updatedAt: `${date}T18:00:00.000Z`, pendingSync,
      items: [{ userId: 'a', name: 'Ana', present: true }],
    });
    await saveAttendanceDraft(draft('2026-09-30', 'adults'));
    await saveAttendanceDraft(draft('2026-09-29', 'kids'));
    await saveAttendanceDraft(draft('2026-09-28', undefined, false));
    await saveAttendanceDraft({ ...draft('2026-09-27'), dojoId: 'dojo-2' });

    await expect(listPendingAttendanceDrafts('dojo-1')).resolves.toEqual([
      draft('2026-09-29', 'kids'),
      draft('2026-09-30', 'adults'),
    ]);
  });

  it('preserves edits saved while an older snapshot is being acknowledged', async () => {
    const original = {
      dojoId: 'dojo-1', date: '2026-09-29', updatedAt: '2026-09-29T18:00:00.000Z', pendingSync: true,
      items: [{ userId: 'a', name: 'Ana', present: false }],
    };
    const newer = { ...original, items: [{ ...original.items[0], present: true }] };
    await saveAttendanceDraft(original);
    const [, cleared] = await Promise.all([
      saveAttendanceDraft(newer),
      clearSyncedAttendanceDraft(original),
    ]);
    expect(cleared).toBe(false);
    await expect(loadAttendanceDraft('dojo-1', original.date)).resolves.toEqual(newer);
    await expect(clearSyncedAttendanceDraft(newer)).resolves.toBe(true);
    await expect(listPendingAttendanceDrafts('dojo-1')).resolves.toEqual([]);
  });

  it('keeps confirmed states and safety data in their own date and class after syncing', async () => {
    await saveAttendanceSession({
      dojoId: 'dojo-1', date: '2026-09-29', slotId: 'kids', savedAt: '2026-09-29T10:00:00.000Z',
      items: [{ userId: 'a', name: 'Ana', present: false, medicalNotes: 'Asma' }],
    });
    const synced = {
      dojoId: 'dojo-1', date: '2026-09-29', slotId: 'kids', updatedAt: '', pendingSync: true,
      items: [{ userId: 'a', name: 'Ana', present: true, late: true }],
    };
    await saveAttendanceDraft(synced);
    await rememberSyncedAttendance(synced);
    await clearSyncedAttendanceDraft(synced);
    expect((await loadAttendanceSession('dojo-1', '2026-09-29', 'kids'))?.items[0])
      .toMatchObject({ present: true, late: true, medicalNotes: 'Asma' });
    await expect(loadAttendanceSession('dojo-1', '2026-09-29', 'adults')).resolves.toBeNull();
    await expect(loadAttendanceSession('dojo-1', '2026-09-30', 'kids')).resolves.toBeNull();
  });

  it('rebases a later local edit onto its own successful upload without changing that edit', async () => {
    const original = { dojoId: 'dojo-1', date: '2026-09-29', updatedAt: 'a', pendingSync: true,
      items: [{ userId: 'a', name: 'Ana', present: true, late: false, version: 1 }] };
    const newer = { ...original, updatedAt: 'b', items: [{ ...original.items[0], late: true }] };
    await saveAttendanceDraft(newer);
    await rebaseAttendanceDraft(original, [{ ...original.items[0], version: 2 }]);
    expect((await loadAttendanceDraft('dojo-1', original.date))?.items[0]).toMatchObject({
      present: true, late: true, version: 2, baseline: { present: true, late: false },
    });
  });

  it('caches the weekly schedule for offline use', async () => {
    await saveScheduleCache('dojo-1', [
      { id: 's1', weekday: 2, startTime: '19:00', endTime: null, name: 'Adultos', studentIds: [], rosterConfigured: false },
    ]);
    await expect(loadScheduleCache('dojo-1')).resolves.toEqual([
      { id: 's1', weekday: 2, startTime: '19:00', endTime: null, name: 'Adultos', studentIds: [], rosterConfigured: false },
    ]);
    await expect(loadScheduleCache('otro')).resolves.toEqual([]);
  });

  it('ignores an old cached schedule without class-roster information', async () => {
    localStorage.setItem('attendance_schedule:dojo-old', JSON.stringify([
      { id: 's1', weekday: 2, startTime: '19:00', endTime: null, name: 'Adultos' },
    ]));
    await expect(loadScheduleCache('dojo-old')).resolves.toEqual([]);
  });
});
