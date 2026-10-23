export function dayKey(value: Date | string): string {
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

export function parseDay(value: string): Date {
  return new Date(`${value.slice(0, 10)}T12:00:00.000Z`);
}

export function todayKey(now = new Date()): string {
  return dayKey(now);
}

export function monthRange(month: string): { from: Date; to: Date } {
  const [year, mon] = month.split('-').map(Number);
  const from = new Date(Date.UTC(year, mon - 1, 1, 12, 0, 0));
  const to = new Date(Date.UTC(year, mon, 0, 12, 0, 0));
  return { from, to };
}

export function currentMonth(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}

export function isOverdue(
  status: string,
  dueOn: Date | string | null,
  today = todayKey(),
): boolean {
  if (status !== 'PENDING' || !dueOn) return false;
  return dayKey(dueOn) < today;
}

export function nextPlanChargeOn(startedAt: Date, now = new Date()): Date {
  const start = new Date(startedAt);
  const day = start.getUTCDate();
  const candidate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day, 12, 0, 0),
  );
  const today = parseDay(todayKey(now));
  if (candidate < today) {
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, day, 12, 0, 0),
    );
  }
  return candidate;
}
