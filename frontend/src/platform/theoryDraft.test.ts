import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { clearAuthStorage } from './storage';
import {
  clearLocalTheoryDraft,
  clearTheoryWorkspaces,
  loadLocalTheoryDraft,
  loadTheoryWorkspace,
  saveLocalTheoryDraft,
  saveTheoryWorkspace,
  setTheoryActor,
} from './theoryDraft';
import type { TheoryStudent } from '../services/examTheory.service';
const draft = { answers: { question: 1 }, version: '2026-10-26T10:00:00.000Z' };
describe('theory drafts on the device', () => {
  beforeEach(() => {
    setTheoryActor(null);
    setTheoryActor('adult');
  });
  afterEach(() => {
    setTheoryActor(null);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  it('isolates answers by actor, school, child and attempt', async () => {
    await saveLocalTheoryDraft('adult', 'school', 'child', 'attempt', draft);
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toEqual(draft);
    expect(await loadLocalTheoryDraft('adult', 'other', 'child', 'attempt')).toBeNull();
    expect(await loadLocalTheoryDraft('adult', 'school', 'other', 'attempt')).toBeNull();
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'other')).toBeNull();
    expect(await loadLocalTheoryDraft('other', 'school', 'child', 'attempt')).toBeNull();
    setTheoryActor('other');
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toBeNull();
    await saveLocalTheoryDraft('adult', 'school', 'child', 'attempt', { ...draft, answers: { question: 2 } });
    setTheoryActor('adult');
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toEqual(draft);
  });
  it('preserves unsent answers when the session expires, for reauthentication', async () => {
    await saveLocalTheoryDraft('adult', 'school', 'child', 'attempt', draft);
    setTheoryActor(null);
    await clearAuthStorage();
    setTheoryActor('adult');
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toEqual(draft);
  });
  it('clears explicit logout drafts and prevents late queued writes from resurrecting them', async () => {
    const pending = saveLocalTheoryDraft('adult', 'school', 'child', 'attempt', draft);
    setTheoryActor(null);
    await clearTheoryWorkspaces();
    await pending;
    setTheoryActor('adult');
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toBeNull();
  });
  it('expires answers after seven days and rejects malformed local values', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-26T10:00:00Z'));
    await saveLocalTheoryDraft('adult', 'school', 'child', 'attempt', draft);
    vi.advanceTimersByTime(7 * 86400000 + 1);
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toBeNull();
    localStorage.setItem(
      'dojirapp:theory:adult:school:child:attempt',
      JSON.stringify({ ...draft, answers: { question: -1 }, expiresAt: Date.now() + 1000 }),
    );
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toBeNull();
  });
  it('serializes native writes and removes only the chosen attempt', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    const values = new Map<string, string>();
    vi.mocked(Preferences.set).mockImplementation(async ({ key, value }) => {
      values.set(key, value);
    });
    vi.mocked(Preferences.get).mockImplementation(async ({ key }) => ({ value: values.get(key) ?? null }));
    vi.mocked(Preferences.remove).mockImplementation(async ({ key }) => {
      values.delete(key);
    });
    await Promise.all([
      saveLocalTheoryDraft('adult', 'school', 'child', 'attempt', draft),
      saveLocalTheoryDraft('adult', 'school', 'child', 'attempt', { ...draft, answers: { question: 2 } }),
    ]);
    expect((await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt'))?.answers).toEqual({ question: 2 });
    await clearLocalTheoryDraft('adult', 'school', 'child', 'attempt');
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toBeNull();
  });
  it('caches only pending calls and ignores invalid cache records', async () => {
    const data: TheoryStudent = {
      canAnswer: true,
      staff: false,
      calls: [
        {
          id: 'call',
          status: 'CANCELLED',
          calledAt: '2026-10-26',
          required: true,
          deadline: null,
          targetGrade: null,
          questionnaire: null,
          attempts: [],
        },
      ],
    };
    await saveTheoryWorkspace('adult', 'school', 'child', data);
    expect((await loadTheoryWorkspace('adult', 'school', 'child'))?.calls).toEqual([]);
    localStorage.setItem('dojirapp:theory:adult:school:child:workspace', 'invalid');
    expect(await loadTheoryWorkspace('adult', 'school', 'child')).toBeNull();
  });
});
