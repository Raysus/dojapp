export const WEEKDAY_LABELS = [
  '',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
];

/** Existing students retain their place; the waiting list is promoted in its saved order. */
export function allocateRoster(
  previous: string[],
  requested: string[],
  capacity: number | null,
) {
  const selected = new Set(requested);
  const ordered = [
    ...new Set([...previous.filter((id) => selected.has(id)), ...requested]),
  ];
  return {
    studentIds: capacity == null ? ordered : ordered.slice(0, capacity),
    waitlistStudentIds: capacity == null ? [] : ordered.slice(capacity),
    rosterConfigured: true,
  };
}

const SHORT_TO_WEEKDAY: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

/** Weekday (1 = lunes … 7 = domingo), time "HH:MM" and date "YYYY-MM-DD" in Chile. */
export function nowInChile(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santiago',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    weekday: SHORT_TO_WEEKDAY[get('weekday')] ?? 1,
    time: `${get('hour')}:${get('minute')}`,
    date: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

type SlotLike = { weekday: number; startTime: string };

/** Next class from now (today's classes that have not started yet count). */
export function nextClass<T extends SlotLike>(slots: T[], now = new Date()) {
  if (!slots.length) return null;
  const current = nowInChile(now);
  let best: { slot: T; daysAhead: number } | null = null;
  for (const slot of slots) {
    let daysAhead = (slot.weekday - current.weekday + 7) % 7;
    if (daysAhead === 0 && slot.startTime <= current.time) daysAhead = 7;
    if (
      !best ||
      daysAhead < best.daysAhead ||
      (daysAhead === best.daysAhead && slot.startTime < best.slot.startTime)
    ) {
      best = { slot, daysAhead };
    }
  }
  if (!best) return null;
  const [y, m, d] = current.date.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + best.daysAhead))
    .toISOString()
    .slice(0, 10);
  return { ...best, date };
}

export function isValidTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
