import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { assertReportAccess } from '../school-functions/function-access';
import { calendarChanges } from '../school-operations/class-calendar';
import { nowInChile } from '../schedule/schedule.util';
import { validDay } from '../school-management/continuity-access';
import { studentStateOn, loadContinuityEvents } from './continuity.rules';
@Injectable()
export class SchoolReportsService {
  constructor(private readonly prisma: PrismaService) {}
  async report(
    dojoId: string,
    actorId: string,
    from: string,
    until: string,
    slotId?: string,
    studentId?: string,
  ) {
    await assertReportAccess(this.prisma, dojoId, actorId);
    const start = validDay(from),
      end = validDay(until);
    if (
      end < start ||
      until > nowInChile().date ||
      end.getTime() - start.getTime() > 366 * 86400000
    )
      throw new BadRequestException(
        'Selecciona un período de hasta 366 días, sin fechas futuras.',
      );
    const [dojo, members, records, notices, changes, slots] = await Promise.all(
      [
        this.prisma.dojo.findUnique({
          where: { id: dojoId },
          select: { id: true, name: true },
        }),
        this.prisma.dojoMembership.findMany({
          where: {
            dojoId,
            role: 'STUDENT',
            ...(studentId ? { userId: studentId } : {}),
          },
          select: {
            userId: true,
            createdAt: true,
            user: { select: { name: true } },
          },
          orderBy: { user: { name: 'asc' } },
        }),
        this.prisma.attendance.findMany({
          where: {
            dojoId,
            date: { gte: start, lt: new Date(end.getTime() + 86400000) },
            ...(slotId ? { slotId } : {}),
            ...(studentId ? { userId: studentId } : {}),
          },
          orderBy: [{ date: 'asc' }, { id: 'asc' }],
          take: 50001,
        }),
        this.prisma.absenceNotice.findMany({
          where: {
            dojoId,
            status: 'JUSTIFIED',
            date: { gte: start, lt: new Date(end.getTime() + 86400000) },
            ...(studentId ? { studentId } : {}),
          },
          select: { studentId: true, date: true, slotId: true },
        }),
        calendarChanges(this.prisma, [dojoId], from, until),
        this.prisma.classSlot.findMany({
          where: { dojoId },
          select: {
            id: true,
            dojoId: true,
            name: true,
            startTime: true,
            endTime: true,
            studentIds: true,
            rosterConfigured: true,
          },
        }),
      ],
    );
    if (!dojo) throw new NotFoundException('Escuela no encontrada.');
    if (records.length > 50000)
      throw new BadRequestException(
        'El período tiene demasiados registros. Reduce las fechas o filtra por grupo.',
      );
    if (slotId && !slots.some((slot) => slot.id === slotId))
      throw new BadRequestException('El grupo no pertenece a esta escuela.');
    const known = new Set([
      ...members.map((member) => member.userId),
      ...records.map((row) => row.userId),
    ]);
    if (studentId && !known.has(studentId))
      throw new NotFoundException(
        'El alumno no pertenece al informe de esta escuela.',
      );
    const historical = await this.prisma.studentContinuityRecord.findMany({
      where: { dojoId, ...(studentId ? { studentId } : {}) },
      select: {
        studentId: true,
        student: { select: { name: true } },
        createdAt: true,
        events: { orderBy: { sequence: 'asc' } },
      },
    });
    const ids = [
      ...new Set([...known, ...historical.map((row) => row.studentId)]),
    ];
    const states = await loadContinuityEvents(this.prisma, dojoId, ids);
    const names = new Map(
      members.map((member) => [member.userId, member.user.name ?? 'Alumno']),
    );
    historical.forEach((row) =>
      names.set(row.studentId, row.student.name ?? 'Alumno'),
    );
    const missing = ids.filter((id) => !names.has(id));
    if (missing.length) {
      const people = await this.prisma.user.findMany({
        where: { id: { in: missing } },
        select: { id: true, name: true },
      });
      people.forEach((user) => names.set(user.id, user.name ?? 'Alumno'));
    }
    const latest = new Map<string, (typeof records)[number]>();
    for (const row of records)
      latest.set(
        [row.userId, row.date.toISOString().slice(0, 10), row.slotId].join(':'),
        row,
      );
    const attendance = [...latest.values()].map((row) => {
      const date = row.date.toISOString().slice(0, 10),
        slot = slots.find((item) => item.id === row.slotId);
      const suspended = changes.some(
        (change) =>
          change.date.toISOString().slice(0, 10) === date &&
          change.status === 'CANCELLED' &&
          (!change.slotId || change.slotId === row.slotId),
      );
      const operational = studentStateOn(states.get(row.userId) ?? [], date);
      const justified =
        !row.present &&
        !row.late &&
        notices.some(
          (notice) =>
            notice.studentId === row.userId &&
            notice.date.toISOString().slice(0, 10) ===
              row.date.toISOString().slice(0, 10) &&
            (!notice.slotId || notice.slotId === row.slotId),
        );
      return {
        studentId: row.userId,
        name: names.get(row.userId) ?? 'Alumno',
        date,
        slotId: row.slotId,
        className: slot?.name ?? 'Lista del día',
        present: row.present || row.late,
        late: row.late,
        justified,
        excluded: suspended || operational !== 'ACTIVE',
        excludedReason: suspended
          ? 'Clase suspendida'
          : operational === 'PAUSED'
            ? 'Pausa individual'
            : operational === 'WITHDRAWN'
              ? 'Retiro confirmado'
              : null,
      };
    });
    const students = ids
      .filter(
        (id) =>
          !slotId ||
          attendance.some((row) => row.studentId === id) ||
          slots.some(
            (slot) =>
              slot.id === slotId &&
              (!slot.rosterConfigured || slot.studentIds.includes(id)),
          ),
      )
      .map((id) => {
        const own = attendance.filter(
            (row) => row.studentId === id && !row.excluded,
          ),
          present = own.filter((row) => row.present).length,
          justified = own.filter((row) => row.justified).length;
        return {
          studentId: id,
          name: names.get(id) ?? 'Alumno',
          state: studentStateOn(states.get(id) ?? [], until),
          recorded: own.length,
          present,
          late: own.filter((row) => row.late).length,
          absent: own.filter((row) => !row.present && !row.justified).length,
          justified,
          excluded: attendance.filter(
            (row) => row.studentId === id && row.excluded,
          ).length,
          percentage:
            own.length - justified > 0
              ? Math.round((present / (own.length - justified)) * 100)
              : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const access = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
      select: { role: true },
    });
    const teaching =
      !!access && ['PROFESSOR', 'INSTRUCTOR'].includes(access.role);
    const included = new Set(students.map((row) => row.studentId));
    const events = historical
      .filter((record) => included.has(record.studentId))
      .flatMap((record) =>
        record.events
          .filter((event) => event.startDate >= start && event.startDate <= end)
          .map((event) => ({
            id: event.id,
            studentId: record.studentId,
            name: names.get(record.studentId) ?? 'Alumno',
            kind: event.kind,
            startDate: event.startDate.toISOString().slice(0, 10),
            endDate: event.endDate?.toISOString().slice(0, 10) ?? null,
            reason: teaching ? event.reason : null,
            cancelledFrom:
              event.cancelledFrom?.toISOString().slice(0, 10) ?? null,
            createdAt: event.createdAt.toISOString(),
          })),
      );
    const cohort = members
      .filter(
        (member) =>
          included.has(member.userId) &&
          nowInChile(member.createdAt).date <= from &&
          studentStateOn(states.get(member.userId) ?? [], from) !== 'WITHDRAWN',
      )
      .map((member) => member.userId);
    const withdrawals = [
      ...new Set(
        events
          .filter((event) => event.kind === 'WITHDRAWAL')
          .map((event) => event.studentId),
      ),
    ];
    const returned = [
      ...new Set(
        events
          .filter((event) => event.kind === 'RETURN')
          .map((event) => event.studentId),
      ),
    ];
    await assertReportAccess(this.prisma, dojoId, actorId);
    return {
      dojo,
      from,
      until,
      canManage: access?.role === 'PROFESSOR',
      slots: slots.map((slot) => ({ id: slot.id, name: slot.name })),
      students,
      attendance,
      events,
      summary: {
        students: students.length,
        recorded: students.reduce((sum, row) => sum + row.recorded, 0),
        present: students.reduce((sum, row) => sum + row.present, 0),
        absent: students.reduce((sum, row) => sum + row.absent, 0),
        justified: students.reduce((sum, row) => sum + row.justified, 0),
        withoutRecords: students.filter((row) => row.recorded === 0).length,
        withdrawals: withdrawals.length,
        returns: returned.length,
        paused: students.filter((row) => row.state === 'PAUSED').length,
        cohortAtStart: cohort.length,
        cohortWithdrawals: withdrawals.filter((id) => cohort.includes(id))
          .length,
        withdrawalRate: cohort.length
          ? Math.round(
              (withdrawals.filter((id) => cohort.includes(id)).length /
                cohort.length) *
                1000,
            ) / 10
          : null,
      },
      criteria:
        'Solo se cuentan listas registradas. Las ausencias justificadas se informan por separado. Clases suspendidas y períodos individuales no activos se excluyen del porcentaje, conservando el registro original. La tasa de retiro considera únicamente la cohorte matriculada al inicio según las fechas disponibles; no convierte inactividad en deserción.',
    };
  }
}
