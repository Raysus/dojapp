import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile, startOfChileDay } from '../schedule/schedule.util';
import {
  calendarChanges,
  nextCalendarClass,
  sessionOverride,
} from '../school-operations/class-calendar';
import {
  continuityAudit,
  schoolLock,
  staffAccess,
  studentAccess,
  validDay,
} from '../school-management/continuity-access';
import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';
import {
  ConversionQuery,
  CreateClassPassDto,
  TrialAttendanceDto,
} from './school-day.dto';

const dayMs = 86400000;
const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const passFields = {
  id: true,
  studentId: true,
  student: { select: { name: true } },
  sessions: true,
  startsOn: true,
  endsOn: true,
  revokedAt: true,
  _count: { select: { uses: true } },
} satisfies Prisma.ClassPassSelect;

function passView({
  _count,
  startsOn,
  endsOn,
  ...row
}: Prisma.ClassPassGetPayload<{ select: typeof passFields }>) {
  return {
    ...row,
    startsOn: dayKey(startsOn),
    endsOn: dayKey(endsOn),
    used: _count.uses,
    remaining: row.sessions - _count.uses,
  };
}

@Injectable()
export class SchoolDayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async conversion(dojoId: string, actor: string, query: ConversionQuery) {
    await this.authz.assertProfessorInDojo(actor, dojoId);
    const from = validDay(query.from);
    const until = validDay(query.until);
    if (until < from || until.getTime() - from.getTime() >= 366 * dayMs)
      throw new BadRequestException('Elige un período de hasta 366 días.');

    const where = {
      dojoId,
      createdAt: {
        gte: startOfChileDay(from),
        lt: startOfChileDay(new Date(until.getTime() + dayMs)),
      },
    };
    const [received, verified, booked, attended, enrolled, followUp] =
      await this.prisma.$transaction(
        [
          this.prisma.enrollmentRequest.count({ where }),
          this.prisma.enrollmentRequest.count({
            where: { ...where, verifiedAt: { not: null } },
          }),
          this.prisma.enrollmentRequest.count({
            where: { ...where, firstTrialReservedAt: { not: null } },
          }),
          this.prisma.enrollmentRequest.count({
            where: { ...where, trialAttendance: 'ATTENDED' },
          }),
          this.prisma.enrollmentRequest.count({
            where: { ...where, status: 'APPROVED' },
          }),
          this.prisma.enrollmentRequest.findMany({
            where: {
              ...where,
              status: { in: ['PENDING_EMAIL', 'PENDING_REVIEW'] },
            },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              studentName: true,
              createdAt: true,
              status: true,
              reviewStage: true,
              trialDate: true,
              trialAttendance: true,
              trialAttendanceOn: true,
            },
            take: 101,
          }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    return {
      received,
      verified,
      booked,
      attended,
      enrolled,
      more: followUp.length > 100,
      followUp: followUp.slice(0, 100).map((row) => ({
        ...row,
        trialDate: row.trialDate ? dayKey(row.trialDate) : null,
        trialAttendanceOn: row.trialAttendanceOn
          ? dayKey(row.trialAttendanceOn)
          : null,
      })),
    };
  }

  async markTrial(
    dojoId: string,
    id: string,
    actor: string,
    dto: TrialAttendanceDto,
  ) {
    const date = validDay(dto.day);
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      const request = await tx.enrollmentRequest.findFirst({
        where: { id, dojoId, verifiedAt: { not: null } },
        select: {
          trialDate: true,
          trialAttendanceOn: true,
          trialAttendance: true,
        },
      });
      if (!request)
        throw new NotFoundException('No encontramos una solicitud verificada.');
      const selected = request.trialAttendanceOn ?? request.trialDate;
      if (selected?.getTime() !== date.getTime() || dto.day > nowInChile().date)
        throw new ConflictException(
          'La fecha de la prueba cambió o todavía no llega. Actualiza la solicitud.',
        );
      const status = dto.status === 'PENDING' ? null : dto.status;
      if (request.trialAttendance === status) return { ok: true };
      await tx.enrollmentRequest.update({
        where: { id },
        data: {
          trialAttendance: status,
          trialAttendanceOn: status ? date : null,
        },
      });
      await continuityAudit(
        tx,
        dojoId,
        actor,
        'enrollment_trial',
        id,
        'TRIAL_ATTENDANCE',
        dto.status,
      );
      return { ok: true };
    });
  }

  async day(dojoId: string, actor: string, date: string) {
    await this.authz.assertInstructorInDojo(actor, dojoId);
    const day = validDay(date);
    const now = nowInChile();
    const today = now.date;
    if (date > today)
      throw new BadRequestException(
        'Elige la jornada de hoy o una fecha anterior.',
      );
    const until = dayKey(new Date(Date.parse(today) + 366 * dayMs));
    const range = { gte: day, lt: new Date(day.getTime() + dayMs) };
    const [
      slots,
      changes,
      upcomingChanges,
      memberships,
      attendance,
      closures,
      makeups,
    ] = await Promise.all([
      this.prisma.classSlot.findMany({
        where: {
          dojoId,
          OR: [{ archivedAt: null }, { archivedAt: { gte: day } }],
        },
      }),
      calendarChanges(this.prisma, [dojoId], date, date),
      calendarChanges(this.prisma, [dojoId], today, until),
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: 'STUDENT' },
        select: { userId: true, createdAt: true },
      }),
      this.prisma.attendance.findMany({
        where: { dojoId, date: range },
        select: { slotId: true, userId: true },
      }),
      this.prisma.classClosure.findMany({
        where: { dojoId, date: day },
        select: { slotId: true },
      }),
      this.prisma.absenceNotice.findMany({
        where: { dojoId, makeupDate: range, makeupStatus: 'CONFIRMED' },
        select: { makeupSlotId: true, studentId: true },
      }),
    ]);
    const continuity = await loadContinuityEvents(
      this.prisma,
      dojoId,
      memberships.map((member) => member.userId),
    );
    const active = new Set(
      memberships
        .filter(
          (member) =>
            nowInChile(member.createdAt).date <= date &&
            studentStateOn(continuity.get(member.userId) ?? [], date) ===
              'ACTIVE',
        )
        .map((member) => member.userId),
    );
    const bySlot = new Map<string, Set<string>>();
    for (const row of attendance) {
      if (!bySlot.has(row.slotId)) bySlot.set(row.slotId, new Set());
      bySlot.get(row.slotId)!.add(row.userId);
    }
    const daySlots = slots.filter(
      (slot) =>
        slot.weekday === (day.getUTCDay() || 7) &&
        (nowInChile(slot.createdAt).date <= date || bySlot.has(slot.id)),
    );
    const classes = daySlots
      .map((slot) => {
        const effective = sessionOverride(slot, date, changes);
        const roster = new Set(
          slot.rosterConfigured ? slot.studentIds : active,
        );
        for (const makeup of makeups)
          if (makeup.makeupSlotId === slot.id) roster.add(makeup.studentId);
        const saved = bySlot.get(slot.id) ?? new Set<string>();
        const missing = [...roster].filter(
          (id) => active.has(id) && !saved.has(id),
        ).length;
        return {
          id: slot.id,
          name: slot.name,
          startTime: effective?.startTime ?? slot.startTime,
          cancelled: !effective,
          upcoming:
            date === today && !!effective && effective.startTime > now.time,
          saved: saved.size,
          missing,
          closed: closures.some((row) => row.slotId === slot.id),
        };
      })
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    const next = nextCalendarClass(
      slots.filter((slot) => !slot.archivedAt),
      upcomingChanges,
    );
    const plan =
      next &&
      (await this.prisma.classPlanDay.findFirst({
        where: { dojoId, slotId: next.slot.id, date: validDay(next.date) },
        select: { plan: { select: { title: true } } },
      }));
    return {
      classes,
      generalRecords: bySlot.get('')?.size ?? 0,
      generalClosed: closures.some((row) => row.slotId === ''),
      next: next
        ? {
            id: next.slot.id,
            date: next.date,
            name: next.slot.name,
            startTime: next.slot.startTime,
            planTitle: plan?.plan.title ?? null,
          }
        : null,
    };
  }

  async listPasses(
    dojoId: string,
    actor: string,
    studentId?: string,
    staff = false,
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (studentId && !staff)
        await studentAccess(tx, dojoId, studentId, actor);
      else await staffAccess(tx, dojoId, actor, true);
      const rows = await tx.classPass.findMany({
        where: { dojoId, ...(studentId ? { studentId } : {}) },
        orderBy: [{ endsOn: 'desc' }, { id: 'desc' }],
        select: passFields,
        take: staff || !studentId ? 300 : 30,
      });
      return rows.map(passView);
    });
  }

  async issuePass(dojoId: string, actor: string, dto: CreateClassPassDto) {
    const startsOn = validDay(dto.startsOn);
    const endsOn = validDay(dto.endsOn);
    if (endsOn < startsOn)
      throw new BadRequestException(
        'El vencimiento debe ser igual o posterior al inicio.',
      );
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      const existing = await tx.classPass.findUnique({
        where: { id: dto.requestId },
        select: { ...passFields, dojoId: true },
      });
      if (existing) {
        const { dojoId: school, ...pass } = existing;
        if (
          school !== dojoId ||
          pass.studentId !== dto.studentId ||
          pass.sessions !== dto.sessions ||
          dayKey(pass.startsOn) !== dto.startsOn ||
          dayKey(pass.endsOn) !== dto.endsOn
        )
          throw new ConflictException('El envío corresponde a otro pase.');
        return passView(pass);
      }
      validDay(dto.startsOn, true);
      const member = await tx.dojoMembership.findUnique({
        where: { userId_dojoId: { userId: dto.studentId, dojoId } },
        select: { role: true },
      });
      if (member?.role !== 'STUDENT')
        throw new NotFoundException('El alumno no pertenece a esta escuela.');
      const pass = await tx.classPass.create({
        data: {
          id: dto.requestId,
          dojoId,
          studentId: dto.studentId,
          sessions: dto.sessions,
          startsOn,
          endsOn,
        },
        select: passFields,
      });
      await continuityAudit(
        tx,
        dojoId,
        actor,
        'class_pass',
        pass.id,
        'ISSUED',
        `Pase de ${dto.sessions} clases`,
      );
      return passView(pass);
    });
  }

  async revokePass(dojoId: string, passId: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      const pass = await tx.classPass.findFirst({
        where: { id: passId, dojoId },
        select: passFields,
      });
      if (!pass) throw new NotFoundException('El pase no existe.');
      if (pass.revokedAt) return { ok: true };
      if (pass._count.uses > 0)
        throw new ConflictException(
          'Solo se puede anular un pase sin clases usadas.',
        );
      await tx.classPass.update({
        where: { id: passId },
        data: { revokedAt: new Date() },
      });
      await continuityAudit(
        tx,
        dojoId,
        actor,
        'class_pass',
        pass.id,
        'REVOKED',
        'Pase anulado',
      );
      return { ok: true };
    });
  }
}
