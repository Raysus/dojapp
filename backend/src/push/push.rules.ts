import { DojoRole } from '@prisma/client';
import { todayInChile } from '../events/events.util';

export type PushMessage = {
  title: string;
  body: string;
  url: string;
};

export type ClassSlot = 'eve' | 'day';

export function makeupNotice(input: {
  state: string;
  dojoName: string;
  date: string;
  className: string;
  time: string;
  childName?: string;
}): PushMessage {
  const state =
    input.state === 'CONFIRMED'
      ? 'confirmada'
      : input.state === 'WAITLISTED'
        ? 'en espera'
        : 'cancelada';
  return {
    title: `Recuperación ${state}`,
    body: [
      input.childName,
      input.dojoName,
      input.date,
      input.className,
      input.time,
    ]
      .filter(Boolean)
      .join(' · '),
    url: '/avisos',
  };
}

export function chileHour(now = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Santiago',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return Number(hour);
}

export function classSlot(hour: number): ClassSlot | null {
  if (hour === 18) return 'eve';
  if (hour === 8) return 'day';
  return null;
}

export function wantsFeeReminder(hour: number): boolean {
  return hour === 9;
}

export function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, date + delta));
  return next.toISOString().slice(0, 10);
}

export function reminderDay(now: Date, slot: ClassSlot): string {
  const today = todayInChile(now);
  return slot === 'eve' ? shiftDay(today, 1) : today;
}

export function classNotice(input: {
  when: ClassSlot;
  title: string;
  time: string | null;
  place: string | null;
  dojoName: string;
  dojoId: string;
  role: DojoRole;
}): PushMessage {
  const bits = [input.title];
  if (input.time) bits.push(input.time);
  if (input.place) bits.push(input.place);
  bits.push(input.dojoName);
  return {
    title: input.when === 'eve' ? 'Mañana hay clase' : 'Hoy hay clase',
    body: bits.join(' · '),
    url:
      input.role === DojoRole.STUDENT
        ? '/student#eventos'
        : `/dojos/${input.dojoId}/attendance`,
  };
}

export function examNotice(input: {
  dojoName: string;
  gradeName: string | null;
  notes: string | null;
  childName?: string;
}): PushMessage {
  const bits = [input.dojoName];
  if (input.gradeName) bits.push(input.gradeName);
  if (input.notes) bits.push(input.notes);
  if (input.childName) {
    return {
      title: `Llamaron a examen a ${input.childName.trim().split(/\s+/)[0]}`,
      body: bits.join(' · '),
      url: '/familia',
    };
  }
  return {
    title: 'Te llamaron a examen',
    body: bits.join(' · '),
    url: '/student#examen',
  };
}

export function feeNotice(input: {
  dueToday: boolean;
  title: string;
  categoryLabel: string;
  dojoId: string;
}): PushMessage {
  return {
    title: input.dueToday ? 'Hoy vence un cobro' : 'Mañana vence un cobro',
    body: `${input.categoryLabel} · ${input.title}`,
    url: `/dojos/${input.dojoId}/finance`,
  };
}

/** Days after the due date when a still-unpaid monthly fee gets one more reminder. */
export const DUE_LATE_AFTER_DAYS = 3;

export type DueStage = 'tomorrow' | 'today' | 'late';

export function dueStage(dueOn: string, today: string): DueStage | null {
  if (dueOn === shiftDay(today, 1)) return 'tomorrow';
  if (dueOn === today) return 'today';
  if (dueOn === shiftDay(today, -DUE_LATE_AFTER_DAYS)) return 'late';
  return null;
}

const clp = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
});

/** Monthly fee reminder for the student, or for a guardian when childName is set. */
export function dueNotice(input: {
  stage: DueStage;
  dojoName: string;
  period: string;
  amountCents: number;
  childName?: string;
}): PushMessage {
  const whose = input.childName
    ? `la mensualidad de ${input.childName.trim().split(/\s+/)[0]}`
    : 'tu mensualidad';
  const title =
    input.stage === 'tomorrow'
      ? `Mañana vence ${whose}`
      : input.stage === 'today'
        ? `Hoy vence ${whose}`
        : `Quedó pendiente ${whose}`;
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    body: `${input.dojoName} · ${input.period} · ${clp.format(input.amountCents)}. Se paga directo a la escuela.`,
    url: input.childName ? '/familia' : '/student',
  };
}

/** One notice per school for the staff instead of one per student. */
export function staffDuesNotice(input: {
  dueToday: boolean;
  count: number;
  dojoId: string;
}): PushMessage {
  const what =
    input.count === 1
      ? 'vence 1 mensualidad'
      : `vencen ${input.count} mensualidades`;
  return {
    title: input.dueToday ? `Hoy ${what}` : `Mañana ${what}`,
    body: 'Márcalas como pagadas en la Caja cuando lleguen.',
    url: `/dojos/${input.dojoId}/finance`,
  };
}

export function allowsNotice(
  pref: { classOn: boolean; examOn: boolean; feeOn: boolean } | null,
  kind: 'class' | 'exam' | 'fee',
): boolean {
  if (!pref) return true;
  if (kind === 'class') return pref.classOn;
  if (kind === 'exam') return pref.examOn;
  return pref.feeOn;
}
