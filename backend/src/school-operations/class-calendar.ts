import { ClassException } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
export async function calendarChanges(
  prisma: PrismaService,
  dojoIds: string[],
  from: string,
  until: string,
) {
  if (!dojoIds.length) return []
  return prisma.classException.findMany({
    where: {
      dojoId: { in: dojoIds },
      active: true,
      date: { gte: new Date(from), lte: new Date(until) },
    },
  })
}
export function sessionOverride<
  T extends {
    id: string
    dojoId: string
    startTime: string
    endTime?: string | null
    name: string
  },
>(
  slot: T,
  date: string,
  changes: ClassException[],
): (T & { calendarNote?: string }) | null {
  const rows = changes.filter(
    (c) =>
      c.dojoId === slot.dojoId && c.date.toISOString().slice(0, 10) === date,
  )
  if (
    rows.some(
      (c) => c.status === 'CANCELLED' && (!c.slotId || c.slotId === slot.id),
    )
  )
    return null
  const change = rows.find(
    (c) => c.slotId === slot.id && c.status === 'CHANGED',
  )
  return change
    ? {
        ...slot,
        startTime: change.startTime ?? slot.startTime,
        endTime: change.endTime ?? slot.endTime,
        calendarNote: [
          change.note,
          change.replacementName ? `Reemplazo: ${change.replacementName}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      }
    : slot
}

import { nowInChile } from '../schedule/schedule.util'
export function nextCalendarClass<
  T extends {
    id: string
    dojoId: string
    weekday: number
    startTime: string
    endTime?: string | null
    name: string
  },
>(
  slots: T[],
  changes: ClassException[],
  now = new Date(),
  eligible: (slot: T, date: string) => boolean = () => true,
) {
  const today = nowInChile(now)
  for (let offset = 0; offset < 31; offset++) {
    const day = new Date(new Date(today.date).getTime() + offset * 86400000),
      date = day.toISOString().slice(0, 10)
    const slot = slots
      .filter((s) => s.weekday === (day.getUTCDay() || 7) && eligible(s, date))
      .map((s) => sessionOverride(s, date, changes))
      .filter(
        (s): s is NonNullable<typeof s> =>
          !!s && (offset > 0 || s.startTime > today.time),
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0]
    if (slot) return { slot, date }
  }
  return null
}
