export const WEEKDAYS = [
  { value: 1, label: 'Lunes', short: 'Lun' },
  { value: 2, label: 'Martes', short: 'Mar' },
  { value: 3, label: 'Miércoles', short: 'Mié' },
  { value: 4, label: 'Jueves', short: 'Jue' },
  { value: 5, label: 'Viernes', short: 'Vie' },
  { value: 6, label: 'Sábado', short: 'Sáb' },
  { value: 7, label: 'Domingo', short: 'Dom' },
] as const;

export function weekdayLabel(weekday: number) {
  return WEEKDAYS.find(d => d.value === weekday)?.label ?? '';
}

/** 1 = lunes … 7 = domingo for a "YYYY-MM-DD" date. */
export function weekdayOfDate(isoDate: string) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const js = new Date(y, (m ?? 1) - 1, d ?? 1).getDay();
  return js === 0 ? 7 : js;
}

type SlotLike = { id: string; weekday: number; startTime: string; endTime?: string | null };

export function slotsForDate<T extends SlotLike>(slots: T[], isoDate: string) {
  const weekday = weekdayOfDate(isoDate);
  return slots
    .filter(slot => slot.weekday === weekday)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

function minutes(time: string) {
  const [h, m] = time.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * The class being taught now, or the closest one to now on that day.
 * Returns "" (day list) when there is no class that day.
 */
export function pickDefaultSlot<T extends SlotLike>(slots: T[], isoDate: string, nowTime: string) {
  const today = slotsForDate(slots, isoDate);
  if (!today.length) return '';
  const now = minutes(nowTime);
  let best = today[0];
  let bestDistance = Infinity;
  for (const slot of today) {
    const start = minutes(slot.startTime);
    const end = slot.endTime ? minutes(slot.endTime) : start + 60;
    const distance = now >= start && now <= end ? 0 : Math.min(Math.abs(now - start), Math.abs(now - end));
    if (distance < bestDistance) {
      best = slot;
      bestDistance = distance;
    }
  }
  return best.id;
}

export function slotTimeLabel(slot: { startTime: string; endTime?: string | null }) {
  return slot.endTime ? `${slot.startTime}–${slot.endTime}` : slot.startTime;
}

export function slotStatus(slot: SlotLike, nowTime: string) {
  const now = minutes(nowTime);
  const start = minutes(slot.startTime);
  const end = slot.endTime ? minutes(slot.endTime) : start + 60;
  if (now < start) return 'Próxima';
  if (now < end) return 'En curso';
  return 'Terminó';
}

export function currentTime(now = new Date()) {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
