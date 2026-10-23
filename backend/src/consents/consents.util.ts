import {
  CONSENT_KINDS,
  CONSENT_VERSIONS,
  REQUIRED_CONSENTS,
  type ConsentKind,
} from './consents.catalog';

export type ConsentRecordLike = {
  userId: string;
  kind: string;
  granted: boolean;
  version: string;
  source: string;
  signerName: string | null;
  signerIsGuardian: boolean;
  createdAt: Date;
};

export type ConsentState = 'GRANTED' | 'DENIED' | 'PENDING' | 'STALE';

export type CurrentConsent = {
  kind: ConsentKind;
  state: ConsentState;
  granted: boolean | null;
  version: string | null;
  currentVersion: string;
  decidedAt: string | null;
  source: string | null;
  signerName: string | null;
  signerIsGuardian: boolean;
};

export type ConsentStudent = { userId: string; name: string; email: string };

export function latestByUserKind<T extends ConsentRecordLike>(
  records: T[],
): Map<string, T> {
  const latest = new Map<string, T>();
  for (const rec of records) {
    const key = `${rec.userId}:${rec.kind}`;
    const prev = latest.get(key);
    if (!prev || rec.createdAt > prev.createdAt) latest.set(key, rec);
  }
  return latest;
}

export function toCurrent(
  kind: ConsentKind,
  rec?: ConsentRecordLike,
): CurrentConsent {
  const currentVersion = CONSENT_VERSIONS[kind];
  if (!rec) {
    return {
      kind,
      state: 'PENDING',
      granted: null,
      version: null,
      currentVersion,
      decidedAt: null,
      source: null,
      signerName: null,
      signerIsGuardian: false,
    };
  }
  const stale = rec.version !== currentVersion;
  return {
    kind,
    state: stale ? 'STALE' : rec.granted ? 'GRANTED' : 'DENIED',
    granted: rec.granted,
    version: rec.version,
    currentVersion,
    decidedAt: rec.createdAt.toISOString(),
    source: rec.source,
    signerName: rec.signerName,
    signerIsGuardian: rec.signerIsGuardian,
  };
}

export function currentForUser(
  userId: string,
  records: ConsentRecordLike[],
): CurrentConsent[] {
  const latest = latestByUserKind(records.filter((r) => r.userId === userId));
  return CONSENT_KINDS.map((kind) =>
    toCurrent(kind, latest.get(`${userId}:${kind}`)),
  );
}

export function needsAnswer(state: ConsentState) {
  return state === 'PENDING' || state === 'STALE';
}

function pct(part: number, total: number) {
  return total ? Math.round((part / total) * 100) : 0;
}

export function summarizeConsents(
  students: ConsentStudent[],
  records: ConsentRecordLike[],
) {
  const latest = latestByUserKind(records);

  const rows = students.map((student) => {
    const consents = Object.fromEntries(
      CONSENT_KINDS.map((kind) => [
        kind,
        toCurrent(kind, latest.get(`${student.userId}:${kind}`)),
      ]),
    ) as Record<ConsentKind, CurrentConsent>;
    const values = Object.values(consents);
    const pendingCount = values.filter((c) => needsAnswer(c.state)).length;
    const deniedCount = values.filter((c) => c.state === 'DENIED').length;
    const lastDecisionAt =
      values
        .map((c) => c.decidedAt)
        .filter((d): d is string => !!d)
        .sort()
        .at(-1) ?? null;
    return {
      ...student,
      consents,
      pendingCount,
      deniedCount,
      complete:
        pendingCount === 0 &&
        REQUIRED_CONSENTS.every((kind) => consents[kind].state === 'GRANTED'),
      canParticipate: REQUIRED_CONSENTS.every(
        (kind) => consents[kind].state === 'GRANTED',
      ),
      canPublishImage: consents.IMAGE_USE.state === 'GRANTED',
      canShareInternally: consents.IMAGE_USE.state === 'GRANTED',
      lastDecisionAt,
    };
  });

  const total = rows.length;
  const byKind = Object.fromEntries(
    CONSENT_KINDS.map((kind) => {
      const states = rows.map((r) => r.consents[kind].state);
      const granted = states.filter((s) => s === 'GRANTED').length;
      const denied = states.filter((s) => s === 'DENIED').length;
      const stale = states.filter((s) => s === 'STALE').length;
      const pending = states.filter((s) => s === 'PENDING').length;
      return [
        kind,
        {
          granted,
          denied,
          pending,
          stale,
          grantedRate: pct(granted, total),
          answeredRate: pct(granted + denied, total),
        },
      ];
    }),
  ) as Record<
    ConsentKind,
    {
      granted: number;
      denied: number;
      pending: number;
      stale: number;
      grantedRate: number;
      answeredRate: number;
    }
  >;

  const completeStudents = rows.filter((r) => r.complete).length;
  const totalAnswers = total * CONSENT_KINDS.length;
  const answered = rows.reduce(
    (acc, r) => acc + (CONSENT_KINDS.length - r.pendingCount),
    0,
  );

  const lastActivityAt =
    rows
      .map((r) => r.lastDecisionAt)
      .filter((d): d is string => !!d)
      .sort()
      .at(-1) ?? null;

  return {
    kinds: [...CONSENT_KINDS],
    versions: CONSENT_VERSIONS,
    students: rows,
    byKind,
    kpis: {
      totalStudents: total,
      completeStudents,
      completionRate: pct(completeStudents, total),
      answerRate: pct(answered, totalAnswers),
      pendingStudents: total - completeStudents,
      noPublicImage: rows.filter((r) => !r.canPublishImage).length,
      noInternalImage: rows.filter((r) => !r.canShareInternally).length,
      studentsWithDenials: rows.filter((r) => r.deniedCount > 0).length,
      staleDecisions: Object.values(byKind).reduce(
        (acc, k) => acc + k.stale,
        0,
      ),
      lastActivityAt,
    },
  };
}
