import { DojoRole } from '@prisma/client'
import { todayInChile } from '../events/events.util'

export type PushMessage = {
  title: string
  body: string
  url: string
}

export type ClassSlot = 'eve' | 'day'

export function chileHour(now = new Date()): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Santiago',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(now)
  return Number(hour)
}

export function classSlot(hour: number): ClassSlot | null {
  if (hour === 18) return 'eve'
  if (hour === 8) return 'day'
  return null
}

export function wantsFeeReminder(hour: number): boolean {
  return hour === 9
}

export function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, date + delta))
  return next.toISOString().slice(0, 10)
}

export function reminderDay(now: Date, slot: ClassSlot): string {
  const today = todayInChile(now)
  return slot === 'eve' ? shiftDay(today, 1) : today
}

export function classNotice(input: {
  when: ClassSlot
  title: string
  time: string | null
  place: string | null
  dojoName: string
  dojoId: string
  role: DojoRole
}): PushMessage {
  const bits = [input.title]
  if (input.time) bits.push(input.time)
  if (input.place) bits.push(input.place)
  bits.push(input.dojoName)
  return {
    title: input.when === 'eve' ? 'Mañana hay clase' : 'Hoy hay clase',
    body: bits.join(' · '),
    url:
      input.role === DojoRole.STUDENT
        ? '/student#eventos'
        : `/dojos/${input.dojoId}/attendance`,
  }
}

export function examNotice(input: {
  dojoName: string
  gradeName: string | null
  notes: string | null
  childName?: string
}): PushMessage {
  const bits = [input.dojoName]
  if (input.gradeName) bits.push(input.gradeName)
  if (input.notes) bits.push(input.notes)
  if (input.childName) {
    return {
      title: `Llamaron a examen a ${input.childName.trim().split(/\s+/)[0]}`,
      body: bits.join(' · '),
      url: '/familia',
    }
  }
  return {
    title: 'Te llamaron a examen',
    body: bits.join(' · '),
    url: '/student#examen',
  }
}

export function feeNotice(input: {
  dueToday: boolean
  title: string
  categoryLabel: string
  dojoId: string
}): PushMessage {
  return {
    title: input.dueToday ? 'Hoy vence un cobro' : 'Mañana vence un cobro',
    body: `${input.categoryLabel} · ${input.title}`,
    url: `/dojos/${input.dojoId}/finance`,
  }
}

export function allowsNotice(
  pref: { classOn: boolean; examOn: boolean; feeOn: boolean } | null,
  kind: 'class' | 'exam' | 'fee',
): boolean {
  if (!pref) return true
  if (kind === 'class') return pref.classOn
  if (kind === 'exam') return pref.examOn
  return pref.feeOn
}
