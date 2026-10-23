import { classifyFollowUp, type FollowUpInput } from './follow-ups.rules';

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
});
