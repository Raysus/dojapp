import { BadRequestException, Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { AuthorizationService } from '../authorization/authorization.service'
import { startOfDay, endOfDay, subDays } from 'date-fns'
import { DojoRole } from '@prisma/client'
import { daysSince, INACTIVE_AFTER_DAYS } from '../common/readiness'
import { summarizeAttendance } from '../common/attendance-stats'

/** A student who came to this class within this window is shown as a regular of the class. */
const REGULAR_WINDOW_DAYS = 60

type AttendanceMetric = {
  userId: string
  userName: string
  dojoId: string
  dojoName: string
  totalClasses: number
  attendedClasses: number
  attendancePercentage: number
  lastPresentAt: string | null
  daysSincePresent: number | null
  inactive: boolean
}

type AttendanceItem = {
  userId: string
  present: boolean
  late?: boolean
  note?: string | null
  date?: Date
  slotId?: string | null
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) { }

  async markAttendance({
    dojoId,
    takenById,
    ...item
  }: AttendanceItem & { dojoId: string; takenById: string }) {
    const [saved] = await this.markAttendanceBatch({ dojoId, takenById, items: [item] })
    return saved
  }

  async markAttendanceBatch({
    dojoId,
    takenById,
    items,
  }: {
    dojoId: string
    takenById: string
    items: AttendanceItem[]
  }) {
    // 🔐 defensa en profundidad (aunque el controller ya tenga guards)
    await this.authz.assertInstructorInDojo(takenById, dojoId)

    for (const item of items) {
      await this.authz.assertStudentInDojo(item.userId, dojoId)
    }
    await this.assertSlotsInDojo(
      dojoId,
      items.map((item) => item.slotId ?? ''),
    )
    const scheduled = items.filter(item => item.slotId)
    if (scheduled.length) {
      const slots = await this.prisma.classSlot.findMany({
        where: { dojoId, id: { in: [...new Set(scheduled.map(item => item.slotId!))] } },
        select: { id: true, studentIds: true, rosterConfigured: true },
      })
      const byId = new Map(slots.map(slot => [slot.id, slot]))
      if (scheduled.some(item => {
        const slot = byId.get(item.slotId!)
        return slot?.rosterConfigured && !slot.studentIds.includes(item.userId)
      })) {
        throw new BadRequestException('El alumno no está asignado a este horario')
      }
    }

    return this.prisma.$transaction(
      items.map((item) => {
        const day = startOfDay(item.date ?? new Date())
        const slotId = item.slotId ?? ''
        const isLate = Boolean(item.late)
        const isPresent = item.present || isLate
        return this.prisma.attendance.upsert({
          where: {
            dojoId_userId_date_slotId: {
              dojoId,
              userId: item.userId,
              date: day,
              slotId,
            },
          },
          update: {
            present: isPresent,
            late: isLate,
            note: item.note ?? null,
            takenById,
          },
          create: {
            dojoId,
            userId: item.userId,
            present: isPresent,
            late: isLate,
            note: item.note ?? null,
            takenById,
            date: day,
            slotId,
          },
        })
      }),
    )
  }

  async getAttendanceForDate(
    dojoId: string,
    requestedById: string,
    date?: string,
    slotId = '',
  ) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId)
    await this.assertSlotsInDojo(dojoId, [slotId])

    const day = startOfDay(date ? new Date(date) : new Date())

    const [memberships, records, profiles, regulars, configuredRoster] = await Promise.all([
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: DojoRole.STUDENT },
        include: {
          user: { select: { id: true, name: true, emergencyName: true, emergencyPhone: true } },
        },
        orderBy: { user: { name: 'asc' } },
      }),
      this.prisma.attendance.findMany({
        where: {
          dojoId,
          slotId,
          date: { gte: startOfDay(day), lte: endOfDay(day) },
        },
        select: { userId: true, present: true, late: true, note: true },
      }),
      this.prisma.studentProfile.findMany({
        where: { dojoId },
        select: { userId: true, medicalNotes: true, emergencyName: true, emergencyPhone: true },
      }),
      slotId
        ? this.prisma.attendance.groupBy({
          by: ['userId'],
          where: {
            dojoId,
            slotId,
            present: true,
            date: { gte: subDays(day, REGULAR_WINDOW_DAYS), lt: startOfDay(day) },
          },
        })
        : Promise.resolve([] as Array<{ userId: string }>),
      slotId
        ? this.prisma.classSlot.findFirst({ where: { id: slotId, dojoId }, select: { studentIds: true, rosterConfigured: true } })
        : Promise.resolve(null),
    ])

    const byUserId = new Map(records.map(r => [r.userId, r]))
    const profileByUser = new Map(profiles.map(p => [p.userId, p]))
    const regularIds = new Set(regulars.map(r => r.userId))

    const rosterIds = configuredRoster?.rosterConfigured ? new Set(configuredRoster.studentIds) : null
    return memberships.filter(m => !rosterIds || rosterIds.has(m.userId)).map(m => {
      const rec = byUserId.get(m.userId)
      const profile = profileByUser.get(m.userId)
      return {
        userId: m.userId,
        name: m.user.name,
        date: day.toISOString(),
        slotId,
        present: rec?.present ?? false,
        late: rec?.late ?? false,
        note: rec?.note ?? null,
        regular: regularIds.has(m.userId),
        medicalNotes: profile?.medicalNotes ?? null,
        emergencyName: profile?.emergencyName ?? m.user.emergencyName ?? null,
        emergencyPhone: profile?.emergencyPhone ?? m.user.emergencyPhone ?? null,
      }
    })
  }

  async getAttendanceMetrics(dojoId: string, requestedById: string) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId)

    const [dojo, memberships, sessions, presentRows] = await Promise.all([
      this.prisma.dojo.findUnique({
        where: { id: dojoId },
        select: { id: true, name: true },
      }),
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: DojoRole.STUDENT },
        include: {
          user: { select: { id: true, name: true } },
        },
        orderBy: { user: { name: 'asc' } },
      }),
      this.prisma.attendance.groupBy({
        by: ['date', 'slotId'],
        where: { dojoId },
      }),
      this.prisma.attendance.findMany({
        where: { dojoId, present: true },
        select: { userId: true, date: true, slotId: true },
      }),
    ])

    const stats = summarizeAttendance(sessions, presentRows)
    const totalClasses = stats.totalSessions

    const metrics: AttendanceMetric[] = memberships.map(m => {
      const own = stats.forUser(m.userId)
      const inactiveDays = daysSince(own.lastPresentAt)

      return {
        userId: m.userId,
        userName: m.user.name,
        dojoId,
        dojoName: dojo?.name ?? '',
        totalClasses: own.total,
        attendedClasses: own.attended,
        attendancePercentage: own.percentage,
        lastPresentAt: own.lastPresentAt ? own.lastPresentAt.toISOString() : null,
        daysSincePresent: inactiveDays,
        inactive: inactiveDays === null ? totalClasses > 0 : inactiveDays >= INACTIVE_AFTER_DAYS,
      }
    })

    const avgAttendancePercentage = metrics.length
      ? Math.round(metrics.reduce((acc, x) => acc + x.attendancePercentage, 0) / metrics.length)
      : 0

    return {
      dojoId,
      dojoName: dojo?.name ?? '',
      totalClasses,
      students: metrics,
      avgAttendancePercentage,
    }
  }

  /** Attendance per class of the weekly schedule over the last weeks, for the stats page. */
  async getAttendanceByClass(dojoId: string, requestedById: string, weeks = 8) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId)

    const since = startOfDay(subDays(new Date(), weeks * 7))
    const [slots, sessions, present] = await Promise.all([
      this.prisma.classSlot.findMany({
        where: { dojoId },
        orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
      }),
      this.prisma.attendance.groupBy({
        by: ['date', 'slotId'],
        where: { dojoId, date: { gte: since } },
      }),
      this.prisma.attendance.groupBy({
        by: ['date', 'slotId'],
        where: { dojoId, date: { gte: since }, present: true },
        _count: { _all: true },
      }),
    ])

    const presentBySession = new Map(
      present.map(p => [`${p.date.toISOString()}|${p.slotId}`, p._count._all]),
    )
    const sessionsBySlot = new Map<string, Array<{ date: string; present: number }>>()
    for (const s of sessions) {
      const list = sessionsBySlot.get(s.slotId) ?? []
      list.push({
        date: s.date.toISOString(),
        present: presentBySession.get(`${s.date.toISOString()}|${s.slotId}`) ?? 0,
      })
      sessionsBySlot.set(s.slotId, list)
    }

    const summarize = (slotId: string) => {
      const list = (sessionsBySlot.get(slotId) ?? []).sort((a, b) => a.date.localeCompare(b.date))
      const total = list.reduce((acc, s) => acc + s.present, 0)
      return {
        sessions: list.length,
        avgPresent: list.length ? Math.round((total / list.length) * 10) / 10 : 0,
        recent: list.slice(-8),
      }
    }

    const classes = slots
      .filter(slot => !slot.archivedAt || sessionsBySlot.has(slot.id))
      .map(slot => ({
        slotId: slot.id,
        name: slot.name,
        weekday: slot.weekday,
        startTime: slot.startTime,
        endTime: slot.endTime,
        archived: Boolean(slot.archivedAt),
        ...summarize(slot.id),
      }))
    if (sessionsBySlot.has('')) {
      classes.push({
        slotId: '',
        name: 'Lista del día (sin clase)',
        weekday: 0,
        startTime: '',
        endTime: null,
        archived: false,
        ...summarize(''),
      })
    }

    return { weeks, classes }
  }

  private async assertSlotsInDojo(dojoId: string, slotIds: string[]) {
    const ids = [...new Set(slotIds.filter(Boolean))]
    if (!ids.length) return
    const found = await this.prisma.classSlot.count({ where: { dojoId, id: { in: ids } } })
    if (found !== ids.length) {
      throw new BadRequestException('La clase no pertenece a esta escuela')
    }
  }
}
