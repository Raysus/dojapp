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
  vacationId?: string
}
export type VacationPeriod = {
  id: string
  dojoId: string
  startDate: string
  endDate: string
  note: string
  version: string
  cancelledFrom: string | null
}
export type VacationPeriodInput = Pick<VacationPeriod, 'startDate' | 'endDate' | 'note'>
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
const vacationsPath = (dojoId: string) => `${operationsPath(dojoId)}/calendar/vacations`
export const readVacationPeriods = async (dojoId: string) =>
  (await api.get<VacationPeriod[]>(vacationsPath(dojoId))).data
export const createVacationPeriod = async (dojoId: string, input: VacationPeriodInput) =>
  (await api.post<VacationPeriod>(vacationsPath(dojoId), input)).data
export const updateVacationPeriod = async (dojoId: string, id: string, input: VacationPeriodInput, expectedVersion: string) =>
  (await api.patch<VacationPeriod>(`${vacationsPath(dojoId)}/${id}`, { ...input, expectedVersion })).data
export const withdrawVacationPeriod = async (dojoId: string, id: string, expectedVersion: string) =>
  (await api.post<VacationPeriod>(`${vacationsPath(dojoId)}/${id}/withdraw`, { expectedVersion })).data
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
