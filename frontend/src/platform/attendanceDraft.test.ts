import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadAttendanceDraft,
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
