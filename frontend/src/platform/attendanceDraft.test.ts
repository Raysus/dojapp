import { beforeEach, describe, expect, it } from 'vitest';
import { loadAttendanceRoster, saveAttendanceRoster } from './attendanceDraft';

describe('attendance roster', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keeps the class list after the page was opened online', async () => {
    await saveAttendanceRoster('dojo-1', [
      { userId: 'a', name: 'Ana' },
      { userId: 'a', name: 'Ana' },
      { userId: 'b', name: 'Bruno' },
    ]);
    await expect(loadAttendanceRoster('dojo-1')).resolves.toEqual([
      { userId: 'a', name: 'Ana' },
      { userId: 'b', name: 'Bruno' },
    ]);
    await expect(loadAttendanceRoster('otro')).resolves.toBeNull();
  });
});
