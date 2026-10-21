export type AgendaItem = {
  id: string;
  sharedKey?: string;
  endTime?: string | null;
  kind: string;
  studentId: string;
  childName: string;
  dojoId: string;
  dojoName: string;
  title: string;
  date: string | null;
  time: string | null;
  detail: string;
  view: string;
};
export type AgendaGroup = AgendaItem & { members: AgendaItem[] };
export function groupAgenda(items: AgendaItem[]): AgendaGroup[] {
  const groups = new Map<string, AgendaGroup>();
  for (const item of items) {
    const key =
      item.sharedKey &&
      ['CLASS', 'EVENT', 'CLASS_CANCELLED'].includes(item.kind)
        ? JSON.stringify([item.dojoId, item.sharedKey, item.date, item.time])
        : item.id;
    const group = groups.get(key);
    if (group) {
      group.members.push(item);
      const descriptions = [...new Set(group.members.map((m) => m.detail))];
      group.detail =
        descriptions.length === 1
          ? descriptions[0]
          : group.members.map((m) => `${m.childName}: ${m.detail}`).join(' · ');
    } else groups.set(key, { ...item, id: key, members: [item] });
  }
  return [...groups.values()];
}
const escapeIcs = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
const stamp = (date: Date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
function chileInstant(date: string, time: string) {
  const expected = `${date} ${time.slice(0, 5)}`;
  const format = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  // Chile continental uses UTC-3/UTC-4. Reject nonexistent daylight-saving times.
  for (const hours of [3, 4]) {
    const value = new Date(
      new Date(`${date}T${time.slice(0, 5)}:00Z`).getTime() + hours * 3600000,
    );
    if (
      Number.isFinite(value.getTime()) &&
      format.format(value).replace(',', '') === expected
    )
      return value;
  }
  return null;
}
function fold(line: string) {
  const encoder = new TextEncoder();
  let result = '',
    chunk = '',
    size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      result += chunk + '\r\n';
      chunk = ' ';
      size = 1;
    }
    chunk += char;
    size += bytes;
  }
  return result + chunk;
}
export function agendaCalendar(groups: AgendaGroup[]) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Dojirapp//Agenda familiar//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  let included = 0,
    skipped = 0;
  for (const group of groups) {
    if (!group.date) {
      skipped++;
      continue;
    }
    const start = group.time ? chileInstant(group.date, group.time) : null;
    if (group.time && !start) {
      skipped++;
      continue;
    }
    const uid = group.sharedKey
      ? `${group.dojoId}:${group.sharedKey.replace(/^cancelled:/, 'class:')}:${group.date}`
      : group.id;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${encodeURIComponent(uid)}@dojirapp.cl`,
      `DTSTAMP:${stamp(new Date())}`,
      `SUMMARY:${escapeIcs(group.title)}`,
      ...(group.kind === 'CLASS_CANCELLED' ? ['STATUS:CANCELLED'] : []),
      `DESCRIPTION:${escapeIcs(`${group.members.map((m) => m.childName).join(', ')} · ${group.dojoName}\n${group.detail}\nAgenda suscrita a Dojirapp. La frecuencia de actualización depende de tu calendario.`)}`,
    );
    if (start) {
      lines.push(`DTSTART:${stamp(start)}`);
      const end = group.endTime
        ? chileInstant(group.date, group.endTime)
        : null;
      if (end && end > start) lines.push(`DTEND:${stamp(end)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${group.date.replace(/-/g, '')}`);
      const next = new Date(
        new Date(group.date + 'T12:00:00Z').getTime() + 86400000,
      )
        .toISOString()
        .slice(0, 10);
      lines.push(`DTEND;VALUE=DATE:${next.replace(/-/g, '')}`);
    }
    lines.push('END:VEVENT');
    included++;
  }
  lines.push('END:VCALENDAR');
  return { text: lines.map(fold).join('\r\n') + '\r\n', included, skipped };
}
