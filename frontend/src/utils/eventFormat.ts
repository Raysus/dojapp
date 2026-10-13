export function todayInChile(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function timeInChile(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Santiago',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now)
}

export function isUpcomingEvent(date: string, today = todayInChile()): boolean {
  return date.slice(0, 10) >= today;
}

export function formatEventDay(date: string): string {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  const noon = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat('es-CL', {
    timeZone: 'America/Santiago',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(noon);
}

export function formatEventWhen(date: string, time?: string | null): string {
  const day = formatEventDay(date);
  return time ? `${day} · ${time}` : day;
}
