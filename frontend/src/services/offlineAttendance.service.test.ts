import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareAttendanceDay } from './offlineAttendance.service';
import { getDojoSchedule } from './schedule.service';
import { getAttendanceForDate } from './professor.service';
import { getClassPlan } from './lessonPlans.service';
import { listPendingAttendanceDrafts, loadAttendanceDraft, loadAttendanceSession, loadPreparedAttendanceDay, saveAttendanceDraft } from '../platform/attendanceDraft';

vi.mock('./schedule.service', () => ({ getDojoSchedule: vi.fn() }));
vi.mock('./professor.service', () => ({ getAttendanceForDate: vi.fn() }));
vi.mock('./lessonPlans.service', () => ({ getClassPlan: vi.fn() }));

const date = '2026-09-29';
const slots = [
  { id: 'kids', dojoId: 'd1', weekday: 2, name: 'Infantil', startTime: '18:00', endTime: null, studentIds: ['ana'], rosterConfigured: true },
  { id: 'adults', dojoId: 'd1', weekday: 2, name: 'Adultos', startTime: '19:00', endTime: null, studentIds: ['bruno'], rosterConfigured: true },
  { id: 'other', dojoId: 'd1', weekday: 3, name: 'Miércoles', startTime: '18:00', endTime: null, studentIds: [], rosterConfigured: false },
];

describe('prepare attendance day', () => {
  beforeEach(() => {
    vi.mocked(getDojoSchedule).mockResolvedValue(slots);
    vi.mocked(getAttendanceForDate).mockReset().mockImplementation(async (_, day, slotId) => [{
      userId: slotId === 'adults' ? 'bruno' : 'ana', name: slotId === 'adults' ? 'Bruno' : 'Ana', date: day!, present: true,
    }]);
    vi.mocked(getClassPlan).mockImplementation(async (_, day, slotId = '') => ({
      date: day, slotId, classMinutes: 60, plan: null, history: [],
    }));
  });

  it('downloads all sessions for the date without creating or overwriting pending edits', async () => {
    const draft = { dojoId: 'd1', date, slotId: 'kids', items: [{ userId: 'ana', name: 'Ana', present: false }], updatedAt: '', pendingSync: true };
    await saveAttendanceDraft(draft);
    const day = await prepareAttendanceDay('d1', date);
    expect(day.sessions.map(session => session.slotId)).toEqual(['', 'kids', 'adults']);
    expect(getAttendanceForDate).toHaveBeenCalledTimes(3);
    expect((await loadAttendanceSession('d1', date, 'adults'))?.items[0].name).toBe('Bruno');
    await expect(loadAttendanceDraft('d1', date, 'kids')).resolves.toEqual(draft);
    expect(await listPendingAttendanceDrafts('d1')).toHaveLength(1);
  });

  it('does not mark an incomplete download ready or replace a previously prepared day', async () => {
    const original = await prepareAttendanceDay('d1', date);
    vi.mocked(getAttendanceForDate).mockRejectedValue(new Error('disconnected'));
    await expect(prepareAttendanceDay('d1', date)).rejects.toThrow('disconnected');
    await expect(loadPreparedAttendanceDay('d1', date)).resolves.toEqual(original);
    await expect(prepareAttendanceDay('d1', '2026-09-30')).rejects.toThrow('disconnected');
    await expect(loadPreparedAttendanceDay('d1', '2026-09-30')).resolves.toBeNull();
  });
});
