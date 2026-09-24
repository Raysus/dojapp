import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import { AuthorizationService } from '../authorization/authorization.service'
import { startOfDay, endOfDay } from 'date-fns'
import { DojoRole } from '@prisma/client'
import { daysSince, INACTIVE_AFTER_DAYS } from '../common/readiness'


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


@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) { }

  async markAttendance({
    dojoId,
    userId,
    present,
    late = false,
    note,
    takenById,
    date,
  }: {
    dojoId: string
    userId: string
    present: boolean
    late?: boolean
    note?: string | null
    takenById: string
    date?: Date
  }) {
    // 🔐 defensa en profundidad (aunque el controller ya tenga guards)
    await this.authz.assertInstructorInDojo(takenById, dojoId)
    await this.authz.assertStudentInDojo(userId, dojoId)

    const day = startOfDay(date ?? new Date())
    const isLate = Boolean(late)
    const isPresent = present || isLate

    return this.prisma.attendance.upsert({
      where: {
        dojoId_userId_date: {
          dojoId,
          userId,
          date: day,
        },
      },
      update: {
        present: isPresent,
        late: isLate,
        note: note ?? null,
        takenById,
      },
      create: {
        dojoId,
        userId,
        present: isPresent,
        late: isLate,
        note: note ?? null,
        takenById,
        date: day,
      },
    })
  }

  async markAttendanceBatch({
    dojoId,
    takenById,
    items,
  }: {
    dojoId: string
    takenById: string
    items: Array<{ userId: string; present: boolean; late?: boolean; note?: string | null; date?: Date }>
  }) {
    await this.authz.assertInstructorInDojo(takenById, dojoId)

    for (const item of items) {
      await this.authz.assertStudentInDojo(item.userId, dojoId)
    }

    return this.prisma.$transaction(
      items.map((item) => {
        const day = startOfDay(item.date ?? new Date())
        const isLate = Boolean(item.late)
        const isPresent = item.present || isLate
        return this.prisma.attendance.upsert({
          where: {
            dojoId_userId_date: {
              dojoId,
              userId: item.userId,
              date: day,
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
          },
        })
      }),
    )
  }

  async getAttendanceForDate(dojoId: string, requestedById: string, date?: string) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId)

    const day = startOfDay(date ? new Date(date) : new Date())

    const memberships = await this.prisma.dojoMembership.findMany({
      where: { dojoId, role: DojoRole.STUDENT },
      include: {
        user: { select: { id: true, name: true } },
      },
      orderBy: { user: { name: 'asc' } },
    })

    const records = await this.prisma.attendance.findMany({
      where: {
        dojoId,
        date: {
          gte: startOfDay(day),
          lte: endOfDay(day),
        },
      },
      select: { userId: true, present: true, late: true, note: true },
    })

    const byUserId = new Map(records.map(r => [r.userId, r]))

    return memberships.map(m => {
      const rec = byUserId.get(m.userId)
      return {
        userId: m.userId,
        name: m.user.name,
        date: day.toISOString(),
        present: rec?.present ?? false,
        late: rec?.late ?? false,
        note: rec?.note ?? null,
      }
    })
  }

  async getAttendanceMetrics(dojoId: string, requestedById: string) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId)

    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { id: true, name: true },
    })

    const memberships = await this.prisma.dojoMembership.findMany({
      where: { dojoId, role: DojoRole.STUDENT },
      include: {
        user: { select: { id: true, name: true } },
      },
      orderBy: { user: { name: 'asc' } },
    })

    // Calcula "cantidad de clases" como cantidad de días distintos donde se tomó asistencia.
    // Como guardamos la fecha normalizada a startOfDay(), esto es consistente.
    const [distinctDays, attendedByUser, lastPresent] = await Promise.all([
      this.prisma.attendance.groupBy({
        by: ['date'],
        where: { dojoId },
      }),
      this.prisma.attendance.groupBy({
        by: ['userId'],
        where: { dojoId, present: true },
        _count: { _all: true },
      }),
      this.prisma.attendance.groupBy({
        by: ['userId'],
        where: { dojoId, present: true },
        _max: { date: true },
      }),
    ])
    const totalClasses = distinctDays.length
    const attendedMap = new Map(
      attendedByUser.map(row => [row.userId, row._count._all]),
    )
    const lastPresentMap = new Map(
      lastPresent.map(row => [row.userId, row._max.date]),
    )

    const metrics: AttendanceMetric[] = memberships.map(m => {
      const attendedClasses = attendedMap.get(m.userId) ?? 0
      const attendancePercentage = totalClasses
        ? Math.round((attendedClasses / totalClasses) * 100)
        : 0
      const lastPresentAt = lastPresentMap.get(m.userId) ?? null
      const inactiveDays = daysSince(lastPresentAt)

      return {
        userId: m.userId,
        userName: m.user.name,
        dojoId,
        dojoName: dojo?.name ?? '',
        totalClasses,
        attendedClasses,
        attendancePercentage,
        lastPresentAt: lastPresentAt ? lastPresentAt.toISOString() : null,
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
}
