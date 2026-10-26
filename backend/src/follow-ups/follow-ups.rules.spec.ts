import {
  attendanceDay,
  classifyFollowUp,
  elapsedOpenDays,
  followUpWindowStart,
  type FollowUpInput,
} from './follow-ups.rules';

const now = new Date('2026-09-29T15:00:00.000Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

const base: FollowUpInput = {
  joinedAt: daysAgo(400),
  lastPresentAt: null,
  presentLast14: 0,
  lastContactAt: null,
  trackingSince: daysAgo(500),
};

describe('classifyFollowUp', () => {
  it('keeps a new student in the beginner list without judging the first week', () => {
    const r = classifyFollowUp({ ...base, joinedAt: daysAgo(3) }, now);
    expect(r).toMatchObject({ kind: 'beginner', atRisk: false });
  });

  it('flags a beginner coming less than twice in two weeks', () => {
    const r = classifyFollowUp(
      {
        ...base,
        joinedAt: daysAgo(30),
        lastPresentAt: daysAgo(5),
        presentLast14: 1,
      },
      now,
    );
    expect(r).toMatchObject({
      kind: 'beginner',
      atRisk: true,
      inactive: false,
    });
  });

  it('does not flag a beginner training regularly', () => {
    const r = classifyFollowUp(
      {
        ...base,
        joinedAt: daysAgo(30),
        lastPresentAt: daysAgo(1),
        presentLast14: 4,
      },
      now,
    );
    expect(r).toMatchObject({ kind: 'beginner', atRisk: false });
  });

  it('lists veterans only when they stop coming', () => {
    expect(
      classifyFollowUp(
        { ...base, lastPresentAt: daysAgo(2), presentLast14: 3 },
        now,
      ).kind,
    ).toBeNull();
    expect(
      classifyFollowUp({ ...base, lastPresentAt: daysAgo(20) }, now),
    ).toMatchObject({
      kind: 'inactive',
      atRisk: true,
      daysSincePresent: 20,
    });
  });

  it('counts absence only since the school started taking attendance', () => {
    expect(
      classifyFollowUp({ ...base, trackingSince: daysAgo(5) }, now).kind,
    ).toBeNull();
    expect(
      classifyFollowUp({ ...base, trackingSince: daysAgo(20) }, now).kind,
    ).toBe('inactive');
  });

  it('never calls anyone inactive in a school without attendance', () => {
    expect(
      classifyFollowUp({ ...base, trackingSince: null }, now).kind,
    ).toBeNull();
    expect(
      classifyFollowUp(
        { ...base, joinedAt: daysAgo(30), trackingSince: null },
        now,
      ),
    ).toMatchObject({ kind: 'beginner', atRisk: false });
  });

  it('marks a recent contact', () => {
    const r = classifyFollowUp(
      { ...base, lastPresentAt: daysAgo(20), lastContactAt: daysAgo(2) },
      now,
    );
    expect(r.recentlyContacted).toBe(true);
  });

  it('does not turn a school vacation into inactivity and preserves calendar age', () => {
    const closedDates = new Set(
      Array.from({ length: 20 }, (_, i) => attendanceDay(daysAgo(i + 1))),
    );
    expect(
      classifyFollowUp(
        { ...base, lastPresentAt: daysAgo(21), closedDates },
        now,
      ),
    ).toMatchObject({
      kind: null,
      inactive: false,
      daysSincePresent: 21,
      effectiveDaysSincePresent: 1,
    });
  });

  it('retains inactivity that was already present before a closure', () => {
    const closedDates = new Set(
      Array.from({ length: 20 }, (_, i) => attendanceDay(daysAgo(i + 1))),
    );
    expect(
      classifyFollowUp(
        { ...base, lastPresentAt: daysAgo(40), closedDates },
        now,
      ),
    ).toMatchObject({ kind: 'inactive', effectiveDaysSincePresent: 20 });
  });

  it('does not judge a beginner whose first week elapsed during a closure', () => {
    const closedDates = new Set(
      Array.from({ length: 30 }, (_, i) => attendanceDay(daysAgo(i + 1))),
    );
    expect(
      classifyFollowUp({ ...base, joinedAt: daysAgo(20), closedDates }, now),
    ).toMatchObject({ kind: 'beginner', atRisk: false, inactive: false });
  });

  it('retains a beginner risk after seven observed days before a closure', () => {
    const closedDates = new Set(
      Array.from({ length: 20 }, (_, i) => attendanceDay(daysAgo(i + 1))),
    );
    expect(
      classifyFollowUp(
        {
          ...base,
          joinedAt: daysAgo(30),
          lastPresentAt: daysAgo(25),
          presentLast14: 1,
          closedDates,
        },
        now,
      ),
    ).toMatchObject({ kind: 'beginner', atRisk: true, inactive: false });
  });

  it('keeps timestamp dates in Chile and attendance date-only values intact', () => {
    expect(
      classifyFollowUp(
        {
          ...base,
          joinedAt: new Date('2026-09-22T01:00:00Z'),
          lastPresentAt: new Date('2026-09-28T00:00:00Z'),
          presentLast14: 2,
        },
        new Date('2026-09-29T02:00:00Z'),
      ),
    ).toMatchObject({ daysSinceJoined: 7, daysSincePresent: 0, atRisk: false });
  });
});

describe('follow-up closure windows', () => {
  it('deduplicates closures and ignores closures outside the elapsed interval', () => {
    const closedDates = new Set([
      '2026-09-01',
      '2026-09-26',
      '2026-09-26',
      '2026-09-27',
      '2026-09-29',
      '2026-10-01',
    ]);
    expect(elapsedOpenDays('2026-09-25', '2026-09-29', closedDates)).toBe(2);
    expect(elapsedOpenDays('2026-10-01', '2026-09-29', closedDates)).toBe(0);
  });

  it('extends the 14-day evidence window through a 20-day vacation', () => {
    const closedDates = new Set(
      Array.from({ length: 20 }, (_, i) => attendanceDay(daysAgo(i + 1))),
    );
    expect(followUpWindowStart('2026-09-29', closedDates)).toBe('2026-08-26');
    expect(followUpWindowStart('2026-09-29', new Set())).toBe('2026-09-15');
  });
});
