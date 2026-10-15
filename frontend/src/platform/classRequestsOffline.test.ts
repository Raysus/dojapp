import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { enqueueClassRequest, listQueuedClassRequests, loadClassRequestTargets, saveClassRequestTargets } from './classRequestsOffline';
describe('account-scoped notice storage', () => {
  beforeEach(() => { vi.restoreAllMocks(); });
  it('survives reopening and isolates both the account and student', async () => {
    await enqueueClassRequest('parent', 'dojo', 'child1', { date: '2099-10-20', reason: 'Ausencia' });
    await enqueueClassRequest('parent', 'dojo', 'child2', { date: '2099-10-20', reason: 'Otra ausencia' });
    expect(await listQueuedClassRequests('other-account')).toEqual([]);
    expect((await listQueuedClassRequests('parent')).map(row => row.studentId).sort()).toEqual(['child1', 'child2']);
    await expect(enqueueClassRequest('parent', 'dojo', 'child1', { date: '2099-10-20', reason: 'Duplicado' })).rejects.toThrow('Ya hay un aviso pendiente');
  });
  it('persists in native Preferences without relying on web storage', async () => {
    const disk = new Map<string, string>();
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.mocked(Preferences.set).mockImplementation(async ({ key, value }) => { disk.set(key, value); });
    vi.mocked(Preferences.get).mockImplementation(async ({ key }) => ({ value: disk.get(key) ?? null }));
    vi.mocked(Preferences.keys).mockImplementation(async () => ({ keys: [...disk.keys()] }));
    const entry = await enqueueClassRequest('parent', 'dojo', 'child', { date: '2099-10-20', reason: 'Ausencia' });
    localStorage.clear();
    expect((await listQueuedClassRequests('parent'))[0].id).toBe(entry.id);
    expect(await listQueuedClassRequests('someone-else')).toEqual([]);
  });
  it('stores minimal schedules and preserves the preparation date', async () => {
    const targets = [{ dojoId: 'd', studentId: 's', dojoName: 'Dojo', name: 'Ana', slots: [{ id: 'slot', weekday: 2, startTime: '18:00', endTime: null, name: 'Infantil', studentIds: ['private'] }] }];
    await saveClassRequestTargets('parent', targets, '2026-10-15T18:00:00Z');
    await saveClassRequestTargets('parent', targets);
    const cache = await loadClassRequestTargets('parent');
    expect(cache?.items[0].slots[0]).not.toHaveProperty('studentIds');
    expect(cache?.preparedAt).toBe('2026-10-15T18:00:00Z');
    expect(await loadClassRequestTargets('other')).toBeNull();
  });
});
