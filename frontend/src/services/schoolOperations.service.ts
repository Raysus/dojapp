import { api } from '../api/axios'
export type CalendarChange = {
  id: string
  dojoId: string
  slotId: string
  date: string
  status: 'CANCELLED' | 'CHANGED'
  startTime: string | null
  endTime: string | null
  replacementName: string | null
  note: string
  className: string
}
export type Announcement = {
  id: string
  active: boolean
  title: string
  body: string
  publishedAt: string
  readAt: string | null
  canConfirm: boolean
}
export type ReadReceipt = {
  userId: string
  audienceRole: string
  readAt: string | null
  user: { name: string }
}
export const operationsPath = (dojoId: string) => `/dojos/${dojoId}/operations`
export const readCalendar = async (dojoId: string) =>
  (await api.get<CalendarChange[]>(`${operationsPath(dojoId)}/calendar`)).data
export const readAnnouncements = async (dojoId: string) =>
  (await api.get<Announcement[]>(`${operationsPath(dojoId)}/announcements`))
    .data
export const CALENDAR_CHANGED = 'dojirapp:calendar-changed'
export function effectiveClass<
  T extends {
    id: string
    dojoId: string
    startTime: string
    endTime: string | null
  },
>(slot: T, date: string, changes: CalendarChange[]) {
  const rows = changes.filter(
    (c) => c.date === date && (!slot.dojoId || c.dojoId === slot.dojoId),
  )
  if (
    rows.some(
      (c) => c.status === 'CANCELLED' && (!c.slotId || c.slotId === slot.id),
    )
  )
    return null
  const row = rows.find((c) => c.slotId === slot.id && c.status === 'CHANGED')
  return row
    ? {
        ...slot,
        startTime: row.startTime ?? slot.startTime,
        endTime: row.endTime ?? slot.endTime,
        calendarNote: [
          row.note,
          row.replacementName ? `Reemplazo: ${row.replacementName}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      }
    : { ...slot, calendarNote: '' }
}
