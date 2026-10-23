import { CONSENT_KINDS, CONSENT_VERSIONS } from './consents.catalog';
import {
  currentForUser,
  latestByUserKind,
  summarizeConsents,
} from './consents.util';

const rec = (
  userId: string,
  kind: string,
  granted: boolean,
  createdAt: string,
  version?: string,
) => ({
  userId,
  kind,
  granted,
  version: version ?? CONSENT_VERSIONS[kind as keyof typeof CONSENT_VERSIONS],
  source: 'SELF',
  signerName: null,
  signerIsGuardian: false,
  createdAt: new Date(createdAt),
});

describe('consents.util', () => {
  it('keeps the most recent decision per user and kind', () => {
    const latest = latestByUserKind([
      rec('a', 'IMAGE_USE', true, '2026-09-01'),
      rec('a', 'IMAGE_USE', false, '2026-09-10'),
      rec('a', 'IMAGE_USE', true, '2026-09-05'),
    ]);
    expect(latest.get('a:IMAGE_USE')?.granted).toBe(false);
  });

  it('marks old versions as STALE and missing kinds as PENDING', () => {
    const current = currentForUser('a', [
      rec('a', 'IMAGE_USE', true, '2026-09-01', '2020-01-01'),
      rec('a', 'PARTICIPATION', false, '2026-09-01'),
    ]);
    const byKind = Object.fromEntries(current.map((c) => [c.kind, c.state]));
    expect(byKind.IMAGE_USE).toBe('STALE');
    expect(byKind.PARTICIPATION).toBe('DENIED');
    expect(byKind.RISK_ACK).toBe('PENDING');
  });

  it('computes KPIs for the dojo', () => {
    const students = [
      { userId: 'a', name: 'Ana', email: 'a@x.cl' },
      { userId: 'b', name: 'Beto', email: 'b@x.cl' },
    ];
    const records = [
      ...CONSENT_KINDS.map((kind) => rec('a', kind, true, '2026-09-20')),
      rec('b', 'IMAGE_USE', false, '2026-09-21'),
    ];
    const summary = summarizeConsents(students, records);

    expect(summary.kpis.totalStudents).toBe(2);
    expect(summary.kpis.completeStudents).toBe(1);
    expect(summary.kpis.completionRate).toBe(50);
    expect(summary.kpis.noPublicImage).toBe(1);
    expect(summary.kpis.studentsWithDenials).toBe(1);
    expect(summary.byKind.IMAGE_USE).toMatchObject({
      granted: 1,
      denied: 1,
      pending: 0,
    });
    expect(summary.students.find((s) => s.userId === 'b')?.pendingCount).toBe(
      CONSENT_KINDS.length - 1,
    );
  });
});
