import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSyncedAttendanceDraft, listPendingAttendanceDrafts, loadAttendanceDraft, saveAttendanceDraft } from './attendanceDraft';

afterEach(() => { vi.restoreAllMocks(); });

describe('native attendance persistence adapter', () => {
  it('recovers a native draft from Preferences with web storage empty and acknowledges it safely', async () => {
    const disk = new Map<string, string>();
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.mocked(Preferences.get).mockImplementation(async ({ key }) => ({ value: disk.get(key) ?? null }));
    vi.mocked(Preferences.set).mockImplementation(async ({ key, value }) => { disk.set(key, value); });
    vi.mocked(Preferences.remove).mockImplementation(async ({ key }) => { disk.delete(key); });
    vi.mocked(Preferences.keys).mockImplementation(async () => ({ keys: [...disk.keys()] }));
    const draft = { dojoId: 'd1', date: '2026-09-29', slotId: 'kids', pendingSync: true, updatedAt: '',
      items: [{ userId: 'ana', name: 'Ana', present: true, version: 2 }] };
    await saveAttendanceDraft(draft);
    localStorage.clear();
    await expect(loadAttendanceDraft('d1', draft.date, draft.slotId)).resolves.toEqual(draft);
    await expect(listPendingAttendanceDrafts('d1')).resolves.toEqual([draft]);
    await expect(clearSyncedAttendanceDraft(draft)).resolves.toBe(true);
    await expect(listPendingAttendanceDrafts('d1')).resolves.toEqual([]);
  });
});
