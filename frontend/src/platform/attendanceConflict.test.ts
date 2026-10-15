import { describe, expect, it } from 'vitest';
import { reviewAttendance } from './attendanceConflict';

const base = { userId: 'a', name: 'Ana', present: false, late: false, version: 1, baseline: { present: false, late: false } };
describe('attendance reconciliation', () => {
  it('combines remote edits to untouched students with local changes to another student', () => {
    const result = reviewAttendance([base, { ...base, userId: 'b', present: true }], [
      { ...base, present: true, version: 2 }, { ...base, userId: 'b' },
    ]);
    expect(result.conflicts).toEqual([]);
    expect(result.items.map(row => [row.userId, row.present, row.version])).toEqual([['a', true, 2], ['b', true, 1]]);
  });
  it('keeps both copies when two devices change the same student differently', () => {
    const local = { ...base, present: true };
    const remote = { ...base, present: true, late: true, version: 2 };
    expect(reviewAttendance([local], [remote]).conflicts).toEqual([{ local, remote }]);
  });
  it('requires review of legacy drafts when a saved remote record differs', () => {
    expect(reviewAttendance([{ userId: 'a', name: 'Ana', present: true }], [{ ...base, version: 0 }]).conflicts).toHaveLength(1);
  });
  it('allows an old offline draft to populate an attendance that was never recorded', () => {
    expect(reviewAttendance([{ userId: 'a', name: 'Ana', present: true }], [{ ...base, version: null }]).conflicts).toEqual([]);
  });
  it('requires review instead of recreating a removed class member', () => {
    expect(reviewAttendance([base], []).conflicts).toEqual([{ local: base }]);
  });
});
