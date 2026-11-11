import { nowInChile } from '../schedule/schedule.util';
import {
  assertParticipation,
  participationState,
} from '../authorization/student-access';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { startOfDay, endOfDay, subDays } from 'date-fns';
import { DojoRole, Prisma } from '@prisma/client';
import { schoolInactivity } from '../common/school-inactivity';
import { summarizeAttendance } from '../common/attendance-stats';
import { calendarChanges } from '../school-operations/class-calendar';
import { updateClassPassUse } from './class-pass-usage';
import {
  attendanceDate,
  attendanceCalendarKey,
  isAttendanceCalendarDate,
  ATTENDANCE_DAY_MS,
} from './attendance-date';
import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';

/** A student who came to this class within this window is shown as a regular of the class. */
const REGULAR_WINDOW_DAYS = 60;

type AttendanceMetric = {
  userId: string;
  userName: string;
  dojoId: string;
  dojoName: string;
  totalClasses: number;
  attendedClasses: number;
  attendancePercentage: number;
  lastPresentAt: string | null;
  daysSincePresent: number | null;
  effectiveDaysSincePresent?: number | null;
  inactive: boolean;
};

type AttendanceItem = {
  userId: string;
  present: boolean;
  late?: boolean;
  note?: string | null;
  date?: Date | string;
  slotId?: string | null;
  expectedVersion?: number | null;
};

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async markAttendance({
    dojoId,
    takenById,
    ...item
  }: AttendanceItem & { dojoId: string; takenById: string }) {
    const [saved] = await this.markAttendanceBatch({
      dojoId,
      takenById,
      items: [item],
    });
    return saved;
  }

  async markAttendanceBatch({
    dojoId,
    takenById,
    items,
  }: {
    dojoId: string;
    takenById: string;
    items: AttendanceItem[];
  }) {
    // 🔐 defensa en profundidad (aunque el controller ya tenga guards)
    await this.authz.assertInstructorInDojo(takenById, dojoId);

    for (const item of items) {
      await this.authz.assertStudentInDojo(item.userId, dojoId);
      if (
        item.expectedVersion !== undefined &&
        item.expectedVersion !== null &&
        (!Number.isSafeInteger(item.expectedVersion) ||
          item.expectedVersion < 0)
      ) {
        throw new BadRequestException('Versión de asistencia inválida');
      }
    }
    await this.assertSlotsInDojo(
      dojoId,
      items.map((item) => item.slotId ?? ''),
    );
    const scheduled = items.filter((item) => item.slotId);
    if (scheduled.length) {
      const slots = await this.prisma.classSlot.findMany({
        where: {
          dojoId,
          id: { in: [...new Set(scheduled.map((item) => item.slotId!))] },
        },
        select: { id: true, studentIds: true, rosterConfigured: true },
      });
      const byId = new Map(slots.map((slot) => [slot.id, slot]));
      for (const item of scheduled) {
        const slot = byId.get(item.slotId!);
        if (slot?.rosterConfigured && !slot.studentIds.includes(item.userId)) {
          const makeup = await this.prisma.absenceNotice.count({
            where: {
              dojoId,
              studentId: item.userId,
              makeupSlotId: item.slotId!,
              makeupDate: {
                gte: attendanceDate(item.date),
                lt: new Date(
                  attendanceDate(item.date).getTime() + ATTENDANCE_DAY_MS,
                ),
              },
              makeupStatus: 'CONFIRMED',
            },
          });
          if (!makeup)
            throw new BadRequestException(
              'El alumno no está asignado a este horario ni tiene una recuperación confirmada',
            );
        }
      }
    }

    if (items.some((item) => item.expectedVersion !== undefined)) {
      const conflict = () =>
        new ConflictException({
          code: 'ATTENDANCE_CONFLICT',
          message:
            'Otro dispositivo cambió la asistencia. Revisa ambos registros antes de sincronizar.',
        });
      try {
        return await this.prisma.$transaction(async (tx) => {
          await this.assertCalendarOpen(tx, dojoId, items);
          await assertParticipation(
            tx,
            dojoId,
            items
              .filter((item) => item.present || item.late)
              .map((item) => item.userId),
          );
          const saved: Awaited<ReturnType<typeof tx.attendance.findUnique>>[] =
            [];
          for (const item of items) {
            const key = {
              dojoId,
              userId: item.userId,
              date: attendanceDate(item.date),
              slotId: item.slotId ?? '',
            };
            const where = { dojoId_userId_date_slotId: key };
            const current = await this.findDayRecord(tx, key, item.date);
            if (current?.date) key.date = current.date;
            const data = {
              present: Boolean(item.present || item.late),
              late: Boolean(item.late),
              takenById,
              ...(item.note !== undefined ? { note: item.note } : {}),
            };
            const identical = (row: typeof current) =>
              row &&
              row.present === data.present &&
              row.late === data.late &&
              (item.note === undefined || row.note === item.note);

            if (
              item.expectedVersion !== undefined &&
              (current?.version ?? null) !== item.expectedVersion
            ) {
              if (identical(current)) {
                saved.push(current);
                continue;
              }
              throw conflict();
            }
            if (!current) {
              const created = await tx.attendance.create({
                data: { ...key, ...data, version: 1 },
              });
              await updateClassPassUse(
                tx,
                null,
                created,
                attendanceCalendarKey(item.date),
              );
              saved.push(created);
              continue;
            }
            const result = await tx.attendance.updateMany({
              where: { ...key, version: current.version },
              data: { ...data, version: { increment: 1 } },
            });
            if (result.count !== 1) {
              const newer = await tx.attendance.findUnique({ where });
              if (identical(newer)) {
                saved.push(newer);
                continue;
              }
              throw conflict();
            }
            const updated = await tx.attendance.findUnique({ where });
            if (updated)
              await updateClassPassUse(
                tx,
                current,
                updated,
                attendanceCalendarKey(item.date),
              );
            await this.auditCorrection(tx, current, updated, takenById);
            saved.push(updated);
          }
          return saved;
        });
      } catch (err) {
        // Concurrent creation of the same previously absent record must roll back the entire batch.
        if ((err as { code?: string }).code === 'P2002') throw conflict();
        throw err;
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await this.assertCalendarOpen(tx, dojoId, items);
      await assertParticipation(
        tx,
        dojoId,
        items
          .filter((item) => item.present || item.late)
          .map((item) => item.userId),
      );
      const saved = [] as Awaited<ReturnType<typeof tx.attendance.upsert>>[];
      for (const item of items) {
        const day = attendanceDate(item.date);
        const slotId = item.slotId ?? '';
        const isLate = Boolean(item.late);
        const isPresent = item.present || isLate;
        const where = {
          dojoId_userId_date_slotId: {
            dojoId,
            userId: item.userId,
            date: day,
            slotId,
          },
        };
        const previous = await this.findDayRecord(
          tx,
          where.dojoId_userId_date_slotId,
          item.date,
        );
        const storedDay = previous?.date ?? day;
        const updated = await tx.attendance.upsert({
          where: {
            dojoId_userId_date_slotId: {
              dojoId,
              userId: item.userId,
              date: storedDay,
              slotId,
            },
          },
          update: {
            version: { increment: 1 },
            present: isPresent,
            late: isLate,
            ...(item.note !== undefined ? { note: item.note } : {}),
            takenById,
          },
          create: {
            version: 1,
            dojoId,
            userId: item.userId,
            present: isPresent,
            late: isLate,
            note: item.note ?? null,
            takenById,
            date: storedDay,
            slotId,
          },
        });
        await updateClassPassUse(
          tx,
          previous,
          updated,
          attendanceCalendarKey(item.date),
        );
        await this.auditCorrection(tx, previous, updated, takenById);
        saved.push(updated);
      }
      return saved;
    });
  }

  private async findDayRecord(
    tx: Prisma.TransactionClient,
    key: { dojoId: string; userId: string; date: Date; slotId: string },
    input?: Date | string,
  ) {
    const current = await tx.attendance.findUnique({
      where: { dojoId_userId_date_slotId: key },
    });
    if (current || !isAttendanceCalendarDate(input)) return current;
    // Keep existing timestamps and versions; no historical rows are rewritten.
    return tx.attendance.findFirst({
      where: {
        ...key,
        date: {
          gte: key.date,
          lt: new Date(key.date.getTime() + ATTENDANCE_DAY_MS),
        },
      },
      orderBy: [{ date: 'asc' }, { id: 'asc' }],
    });
  }

  private async assertCalendarOpen(
    tx: Prisma.TransactionClient,
    dojoId: string,
    items: AttendanceItem[],
  ) {
    // Recheck under the school lock: a recess published while a device syncs wins
    // according to transaction order, without deleting any saved attendance.
    await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
    const dates = items.map((item) => attendanceCalendarKey(item.date)).sort();
    if (!dates.length) return;
    const continuity = await loadContinuityEvents(tx, dojoId, [
      ...new Set(items.map((item) => item.userId)),
    ]);
    if (
      items.some(
        (item) =>
          studentStateOn(
            continuity.get(item.userId) ?? [],
            attendanceCalendarKey(item.date),
          ) !== 'ACTIVE',
      )
    ) {
      throw new ConflictException(
        'El alumno está en pausa o tiene un retiro confirmado para esa fecha. Revisa su continuidad antes de enviar la asistencia; el borrador se conserva.',
      );
    }
    const cancelled = (
      await calendarChanges(tx, [dojoId], dates[0], dates[dates.length - 1])
    ).filter((change) => change.status === 'CANCELLED');
    if (
      items.some((item) =>
        cancelled.some(
          (change) =>
            change.date.toISOString().slice(0, 10) ===
              attendanceCalendarKey(item.date) &&
            (!change.slotId || change.slotId === item.slotId),
        ),
      )
    )
      throw new ConflictException(
        'La sesión fue suspendida. Actualiza el calendario antes de enviar esta asistencia',
      );
  }

  private async auditCorrection(
    tx: Prisma.TransactionClient,
    previous: { present: boolean; late: boolean; note?: string | null } | null,
    next: {
      id: string;
      dojoId: string;
      userId: string;
      date: Date;
      present: boolean;
      late: boolean;
      note?: string | null;
    } | null,
    actorId: string,
  ) {
    if (
      !previous ||
      !next ||
      (previous.present === next.present &&
        previous.late === next.late &&
        previous.note === next.note)
    )
      return;
    const student = await tx.user.findUnique({
      where: { id: next.userId },
      select: { name: true },
    });
    const label = (row: { present: boolean; late: boolean }) =>
      row.late ? 'Tarde' : row.present ? 'Presente' : 'Ausente';
    await tx.auditEvent.create({
      data: {
        dojoId: next.dojoId,
        actorId,
        entity: 'ATTENDANCE',
        entityId: next.id,
        action: 'ATTENDANCE_CORRECTED',
        summary:
          `${next.date.toISOString().slice(0, 10)} · ${student?.name ?? 'Alumno'}: ${label(previous)} → ${label(next)}${previous.note !== next.note ? ' · Observación actualizada' : ''}`.slice(
            0,
            400,
          ),
      },
    });
  }

  async getAttendanceForDate(
    dojoId: string,
    requestedById: string,
    date?: string,
    slotId = '',
  ) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId);
    await this.assertSlotsInDojo(dojoId, [slotId]);

    const day = attendanceDate(date);
    const dayRange = isAttendanceCalendarDate(date)
      ? { gte: day, lt: new Date(day.getTime() + ATTENDANCE_DAY_MS) }
      : { gte: day, lte: endOfDay(day) };

    const [
      memberships,
      records,
      profiles,
      regulars,
      configuredRoster,
      absences,
      makeups,
    ] = await Promise.all([
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: DojoRole.STUDENT },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              emergencyName: true,
              emergencyPhone: true,
            },
          },
        },
        orderBy: { user: { name: 'asc' } },
      }),
      this.prisma.attendance.findMany({
        where: {
          dojoId,
          slotId,
          date: dayRange,
        },
        select: {
          userId: true,
          present: true,
          late: true,
          note: true,
          version: true,
        },
      }),
      this.prisma.studentProfile.findMany({
        where: { dojoId },
        select: {
          userId: true,
          medicalNotes: true,
          emergencyName: true,
          emergencyPhone: true,
        },
      }),
      slotId
        ? this.prisma.attendance.groupBy({
            by: ['userId'],
            where: {
              dojoId,
              slotId,
              present: true,
              date: {
                gte: subDays(day, REGULAR_WINDOW_DAYS),
                lt: day,
              },
            },
          })
        : Promise.resolve([] as Array<{ userId: string }>),
      slotId
        ? this.prisma.classSlot.findFirst({
            where: { id: slotId, dojoId },
            select: { studentIds: true, rosterConfigured: true },
          })
        : Promise.resolve(null),
      this.prisma.absenceNotice.findMany({
        where: {
          dojoId,
          date: dayRange,
          slotId: slotId ? { in: ['', slotId] } : '',
          status: 'JUSTIFIED',
        },
        select: { studentId: true },
      }),
      slotId
        ? this.prisma.absenceNotice.findMany({
            where: {
              dojoId,
              makeupDate: dayRange,
              makeupSlotId: slotId,
              makeupStatus: 'CONFIRMED',
            },
            select: { studentId: true },
          })
        : Promise.resolve([]),
    ]);

    const continuity = await loadContinuityEvents(
      this.prisma,
      dojoId,
      memberships.map((member) => member.userId),
    );
    const byUserId = new Map(records.map((r) => [r.userId, r]));
    const profileByUser = new Map(profiles.map((p) => [p.userId, p]));
    const regularIds = new Set(regulars.map((r) => r.userId));

    const rosterIds = configuredRoster?.rosterConfigured
      ? new Set(configuredRoster.studentIds)
      : null;
    for (const makeup of makeups) rosterIds?.add(makeup.studentId);
    const absentIds = new Set(absences.map((row) => row.studentId));
    const makeupIds = new Set(makeups.map((row) => row.studentId));
    return Promise.all(
      memberships
        .filter((m) => !rosterIds || rosterIds.has(m.userId))
        .filter(
          (m) =>
            byUserId.has(m.userId) ||
            studentStateOn(
              continuity.get(m.userId) ?? [],
              date?.slice(0, 10) ?? nowInChile().date,
            ) === 'ACTIVE',
        )
        .map(async (m) => {
          const rec = byUserId.get(m.userId);
          const profile = profileByUser.get(m.userId);
          return {
            userId: m.userId,
            participation: await participationState(
              this.prisma,
              dojoId,
              m.userId,
            ),
            name: m.user.name,
            date: day.toISOString(),
            slotId,
            present: rec?.present ?? false,
            late: rec?.late ?? false,
            note: rec?.note ?? null,
            version: rec?.version ?? null,
            justified: absentIds.has(m.userId),
            makeup: makeupIds.has(m.userId),
            regular: regularIds.has(m.userId),
            medicalNotes: profile?.medicalNotes ?? null,
            emergencyName:
              profile?.emergencyName ?? m.user.emergencyName ?? null,
            emergencyPhone:
              profile?.emergencyPhone ?? m.user.emergencyPhone ?? null,
          };
        }),
    );
  }

  async getAttendanceMetrics(dojoId: string, requestedById: string) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId);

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
    ]);

    const stats = summarizeAttendance(sessions, presentRows);
    const totalClasses = stats.totalSessions;
    const inactivity = await schoolInactivity(
      this.prisma,
      dojoId,
      memberships,
      sessions,
      presentRows,
    );

    const metrics: AttendanceMetric[] = memberships.map((m) => {
      const own = stats.forUser(m.userId);
      const activity = inactivity.get(m.userId)!;

      return {
        userId: m.userId,
        userName: m.user.name,
        dojoId,
        dojoName: dojo?.name ?? '',
        totalClasses: own.total,
        attendedClasses: own.attended,
        attendancePercentage: own.percentage,
        lastPresentAt: own.lastPresentAt
          ? own.lastPresentAt.toISOString()
          : null,
        daysSincePresent: activity.daysSincePresent,
        effectiveDaysSincePresent: activity.effectiveDaysSincePresent,
        inactive: activity.inactive,
      };
    });

    const avgAttendancePercentage = metrics.length
      ? Math.round(
          metrics.reduce((acc, x) => acc + x.attendancePercentage, 0) /
            metrics.length,
        )
      : 0;

    return {
      dojoId,
      dojoName: dojo?.name ?? '',
      totalClasses,
      students: metrics,
      avgAttendancePercentage,
    };
  }

  /** Attendance per class of the weekly schedule over the last weeks, for the stats page. */
  async getAttendanceByClass(dojoId: string, requestedById: string, weeks = 8) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId);

    const since = startOfDay(subDays(new Date(), weeks * 7));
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
    ]);

    const presentBySession = new Map(
      present.map((p) => [
        `${p.date.toISOString()}|${p.slotId}`,
        p._count._all,
      ]),
    );
    const sessionsBySlot = new Map<
      string,
      Array<{ date: string; present: number }>
    >();
    for (const s of sessions) {
      const list = sessionsBySlot.get(s.slotId) ?? [];
      list.push({
        date: s.date.toISOString(),
        present:
          presentBySession.get(`${s.date.toISOString()}|${s.slotId}`) ?? 0,
      });
      sessionsBySlot.set(s.slotId, list);
    }

    const summarize = (slotId: string) => {
      const list = (sessionsBySlot.get(slotId) ?? []).sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      const total = list.reduce((acc, s) => acc + s.present, 0);
      return {
        sessions: list.length,
        avgPresent: list.length
          ? Math.round((total / list.length) * 10) / 10
          : 0,
        recent: list.slice(-8),
      };
    };

    const classes = slots
      .filter((slot) => !slot.archivedAt || sessionsBySlot.has(slot.id))
      .map((slot) => ({
        slotId: slot.id,
        name: slot.name,
        weekday: slot.weekday,
        startTime: slot.startTime,
        endTime: slot.endTime,
        archived: Boolean(slot.archivedAt),
        ...summarize(slot.id),
      }));
    if (sessionsBySlot.has('')) {
      classes.push({
        slotId: '',
        name: 'Lista del día (sin clase)',
        weekday: 0,
        startTime: '',
        endTime: null,
        archived: false,
        ...summarize(''),
      });
    }

    return { weeks, classes };
  }

  private async assertSlotsInDojo(dojoId: string, slotIds: string[]) {
    const ids = [...new Set(slotIds.filter(Boolean))];
    if (!ids.length) return;
    const found = await this.prisma.classSlot.count({
      where: { dojoId, id: { in: ids } },
    });
    if (found !== ids.length) {
      throw new BadRequestException('La clase no pertenece a esta escuela');
    }
  }
}
