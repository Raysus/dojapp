import { daysSince, INACTIVE_AFTER_DAYS } from '../common/readiness';

/** First months on the mat: most students who quit do it here. */
export const BEGINNER_DAYS = 90;
/** Grace period before judging a beginner's attendance. */
export const BEGINNER_GRACE_DAYS = 7;
/** A beginner coming less than this in the last two weeks is at risk. */
export const BEGINNER_MIN_RECENT = 2;
/** Contacted within these days: shown as done, at the bottom. */
export const RECENT_CONTACT_DAYS = 7;

export type FollowUpInput = {
  joinedAt: Date;
  lastPresentAt: Date | null;
  presentLast14: number;
  lastContactAt: Date | null;
  /** First day the school took attendance; absence only counts from then on. */
  trackingSince: Date | null;
};

export type FollowUpKind = 'beginner' | 'inactive';

export function classifyFollowUp(input: FollowUpInput, now = new Date()) {
  const daysSinceJoined = daysSince(input.joinedAt, now) ?? 0;
  const daysSincePresent = daysSince(input.lastPresentAt, now);
  const tracking = input.trackingSince;
  const absentSince =
    tracking && tracking > input.joinedAt ? tracking : input.joinedAt;
  const inactive = !tracking
    ? false
    : daysSincePresent === null
      ? (daysSince(absentSince, now) ?? 0) >= INACTIVE_AFTER_DAYS
      : daysSincePresent >= INACTIVE_AFTER_DAYS;
  const lastContactDays = daysSince(input.lastContactAt, now);
  const recentlyContacted =
    lastContactDays !== null && lastContactDays < RECENT_CONTACT_DAYS;

  let kind: FollowUpKind | null = null;
  let atRisk = false;
  if (daysSinceJoined <= BEGINNER_DAYS) {
    kind = 'beginner';
    atRisk =
      inactive ||
      (Boolean(tracking) &&
        daysSinceJoined >= BEGINNER_GRACE_DAYS &&
        input.presentLast14 < BEGINNER_MIN_RECENT);
  } else if (inactive) {
    kind = 'inactive';
    atRisk = true;
  }

  return {
    kind,
    atRisk,
    inactive,
    daysSinceJoined,
    daysSincePresent,
    recentlyContacted,
  };
}
