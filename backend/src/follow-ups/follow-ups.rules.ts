import { daysSince, INACTIVE_AFTER_DAYS } from '../common/readiness';
import { nowInChile } from '../schedule/schedule.util';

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
  /** Imported attendance can predate membership; preserve that date-only value. */
  joinedDate?: string;
  lastPresentAt: Date | null;
  presentLast14: number;
  lastContactAt: Date | null;
  /** First day the school took attendance; absence only counts from then on. */
  trackingSince: Date | null;
  /** Whole-school closures only; recorded attendance remains unchanged. */
  closedDates?: ReadonlySet<string>;
};

export type FollowUpKind = 'beginner' | 'inactive';

const DAY = 86_400_000;

/** Attendance dates are UTC date-only values, unlike account timestamps. */
export function attendanceDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function elapsedOpenDays(
  from: string,
  until: string,
  closedDates: ReadonlySet<string>,
) {
  const elapsed = Math.max(0, (Date.parse(until) - Date.parse(from)) / DAY);
  let closed = 0;
  for (const date of closedDates) {
    if (date >= from && date < until) closed++;
  }
  return Math.max(0, elapsed - closed);
}

/** Extend the evidence window through closures instead of erasing prior risk. */
export function followUpWindowStart(
  today: string,
  closedDates: ReadonlySet<string>,
) {
  let date = Date.parse(today);
  let elapsed = 0;
  while (elapsed < 14) {
    date -= DAY;
    if (!closedDates.has(attendanceDay(new Date(date)))) elapsed++;
  }
  return attendanceDay(new Date(date));
}

export function classifyFollowUp(input: FollowUpInput, now = new Date()) {
  const today = nowInChile(now).date;
  const joinedDate = input.joinedDate ?? nowInChile(input.joinedAt).date;
  const closedDates = input.closedDates ?? new Set<string>();
  const daysSinceJoined = elapsedOpenDays(joinedDate, today, new Set());
  const presentDate = input.lastPresentAt
    ? attendanceDay(input.lastPresentAt)
    : null;
  const daysSincePresent = presentDate
    ? elapsedOpenDays(presentDate, today, new Set())
    : null;
  const effectiveDaysSincePresent = presentDate
    ? elapsedOpenDays(presentDate, today, closedDates)
    : null;
  const tracking = input.trackingSince;
  const trackingDate = tracking ? attendanceDay(tracking) : null;
  const absentSince =
    trackingDate && trackingDate > joinedDate ? trackingDate : joinedDate;
  const observedDays = elapsedOpenDays(absentSince, today, closedDates);
  const inactive = !tracking
    ? false
    : effectiveDaysSincePresent === null
      ? observedDays >= INACTIVE_AFTER_DAYS
      : effectiveDaysSincePresent >= INACTIVE_AFTER_DAYS;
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
        observedDays >= BEGINNER_GRACE_DAYS &&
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
    effectiveDaysSincePresent,
    recentlyContacted,
  };
}
