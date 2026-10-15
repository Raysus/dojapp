import { describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { clearAcceptedClosureDraft, listClosureDrafts, loadClosureDraft, saveClosureDraft, type ClosureDraft } from './classClosureDraft';

const draft: ClosureDraft = { actorId: 'prof', dojoId: 'dojo', updatedAt: '2026-10-15T20:00:00Z', input: { date: '2026-10-15', slotId: 'kids', worked: 'Kihon', nextClass: 'Kata', notes: '', requestId: 'uuid', expectedVersion: null } };
describe('class closure drafts', () => {
  it('isolates accounts, schools, dates and sessions', async () => {
    await saveClosureDraft(draft);
    expect(await listClosureDrafts('other')).toEqual([]);
    expect(await loadClosureDraft('prof', 'other', draft.input.date, 'kids')).toBeNull();
    expect(await loadClosureDraft('prof', 'dojo', draft.input.date, '')).toBeNull();
    expect(await listClosureDrafts('prof')).toEqual([draft]);
  });
  it('acknowledges only the accepted revision and keeps later local edits', async () => {
    await saveClosureDraft(draft);
    const newer = { ...draft, input: { ...draft.input, worked: 'Kumite', requestId: 'new-uuid' } };
    await saveClosureDraft(newer);
    await clearAcceptedClosureDraft(draft);
    expect(await listClosureDrafts('prof')).toEqual([newer]);
    await clearAcceptedClosureDraft(newer);
    expect(await listClosureDrafts('prof')).toEqual([]);
  });
  it('persists in native Preferences and ignores unrelated accounts', async () => {
    const data = new Map<string, string>();
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.mocked(Preferences.get).mockImplementation(async ({ key }) => ({ value: data.get(key) ?? null }));
    vi.mocked(Preferences.set).mockImplementation(async ({ key, value }) => { data.set(key, value); });
    vi.mocked(Preferences.keys).mockImplementation(async () => ({ keys: [...data.keys()] }));
    vi.mocked(Preferences.remove).mockImplementation(async ({ key }) => { data.delete(key); });
    try {
      await saveClosureDraft(draft);
      expect(await loadClosureDraft('prof', 'dojo', draft.input.date, 'kids')).toEqual(draft);
      expect(await listClosureDrafts('other')).toEqual([]);
      await clearAcceptedClosureDraft(draft);
      expect(data.size).toBe(0);
    } finally { vi.mocked(Capacitor.isNativePlatform).mockRestore(); }
  });
});
