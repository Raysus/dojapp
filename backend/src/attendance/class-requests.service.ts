import { eligibleOn } from '../school-records/continuity.rules';
import {
  calendarChanges,
  isSessionSuspended,
  sessionOverride,
} from '../school-operations/class-calendar';
import { queueMakeupNotification } from './makeup-notification';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { parseDay } from '../finance/finance.util';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  CreateAbsenceNoticeDto,
  ReviewAbsenceNoticeDto,
} from './dto/class-request.dto';
import { lockMakeupSlot, promoteSlotMakeups } from './makeup-capacity';

function noticeDay(value: string) {
  const day = parseDay(value);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(day.getTime()) ||
    day.toISOString().slice(0, 10) !== value
  )
    throw new BadRequestException('La fecha no es válida');
  return day;
}
const include = {
  student: { select: { name: true } },
  createdBy: { select: { name: true } },
  reviewedBy: { select: { name: true } },
};

@Injectable()
export class ClassRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  private async assertFamily(
    dojoId: string,
    studentId: string,
    actorId: string,
  ) {
    await this.authz.assertStudentInDojo(studentId, dojoId);
    if (studentId === actorId) return;
    const link = await this.prisma.guardianLink.findUnique({
      where: {
        guardianId_studentId_dojoId: { guardianId: actorId, studentId, dojoId },
      },
    });
    if (!link)
      throw new ForbiddenException(
        'No estás vinculado a este alumno en esta escuela',
      );
  }
  async availability(
    dojoId: string,
    actorId: string,
    value: string,
    studentId = actorId,
  ) {
    await this.assertFamily(dojoId, studentId, actorId);
    if (typeof value !== 'string')
      throw new BadRequestException('Elige una fecha');
    const date = noticeDay(value);
    const today = nowInChile();
    if (
      value < today.date ||
      date.getTime() > new Date(today.date).getTime() + 60 * 86400000
    )
      throw new BadRequestException(
        'Consulta una fecha de los próximos 60 días',
      );
    if (!(await eligibleOn(this.prisma, dojoId, studentId, value))) {
      await this.assertFamily(dojoId, studentId, actorId);
      return {
        date: value,
        checkedAt: new Date().toISOString(),
        items: [],
        unavailableReason:
          'El alumno está en pausa o con retiro confirmado para esta fecha.',
      };
    }
    const [slots, members, confirmed, waiting] = await Promise.all([
      this.prisma.classSlot.findMany({
        where: { dojoId, archivedAt: null, weekday: date.getUTCDay() || 7 },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: 'STUDENT' },
        select: { userId: true },
      }),
      this.prisma.absenceNotice.findMany({
        where: {
          dojoId,
          makeupDate: date,
          status: 'JUSTIFIED',
          makeupStatus: 'CONFIRMED',
        },
        select: { studentId: true, makeupSlotId: true },
      }),
      this.prisma.absenceNotice.findMany({
        where: {
          dojoId,
          makeupDate: date,
          status: 'JUSTIFIED',
          makeupStatus: 'WAITLISTED',
        },
        select: { studentId: true, makeupSlotId: true },
      }),
    ]);
    const trials = await this.prisma.enrollmentRequest.findMany({
      where: {
        dojoId,
        status: 'PENDING_REVIEW',
        verifiedAt: { not: null },
        trialReservedAt: { not: null },
        trialDate: date,
      },
      select: { trialSlotId: true },
    });
    const active = new Set(members.map((m) => m.userId));
    const changes = await calendarChanges(this.prisma, [dojoId], value, value);
    const result = slots
      .map((s) => sessionOverride(s, value, changes))
      .filter(
        (s): s is NonNullable<typeof s> =>
          !!s && (value !== today.date || s.startTime > today.time),
      )
      .map((s) => {
        const assigned = s.rosterConfigured
          ? s.studentIds.filter((id) => active.has(id))
          : [...active];
        const booked = confirmed
          .filter((n) => n.makeupSlotId === s.id && active.has(n.studentId))
          .map((n) => n.studentId);
        const occupied =
          new Set([...assigned, ...booked]).size +
          trials.filter((t) => t.trialSlotId === s.id).length;
        return {
          id: s.id,
          name: s.name,
          startTime: s.startTime,
          endTime: s.endTime,
          available:
            s.capacity == null ? null : Math.max(0, s.capacity - occupied),
          waiting: waiting.filter(
            (n) => n.makeupSlotId === s.id && active.has(n.studentId),
          ).length,
          alreadyAssigned:
            assigned.includes(studentId) || booked.includes(studentId),
        };
      });
    await this.assertFamily(dojoId, studentId, actorId);
    return { date: value, checkedAt: new Date().toISOString(), items: result };
  }
  async mine(dojoId: string, actorId: string, studentId = actorId) {
    await this.assertFamily(dojoId, studentId, actorId);
    const rows = await this.prisma.absenceNotice.findMany({
      where: { dojoId, studentId },
      include,
      orderBy: { date: 'desc' },
      take: 60,
    });
    const ids = [
      ...new Set(
        rows.flatMap((row) =>
          [row.slotId, row.makeupSlotId].filter((id): id is string => !!id),
        ),
      ),
    ];
    const slots = ids.length
      ? await this.prisma.classSlot.findMany({
          where: { dojoId, id: { in: ids } },
          select: { id: true, name: true },
        })
      : [];
    await this.assertFamily(dojoId, studentId, actorId);
    return rows.map((row) => ({
      ...row,
      slotName: slots.find((s) => s.id === row.slotId)?.name ?? null,
      makeupClassName:
        slots.find((s) => s.id === row.makeupSlotId)?.name ?? null,
    }));
  }
  async list(dojoId: string, actorId: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    return this.prisma.absenceNotice.findMany({
      where: { dojoId },
      include,
      orderBy: [{ status: 'asc' }, { date: 'desc' }],
      take: 150,
    });
  }
  private async slot(
    dojoId: string,
    slotId: string,
    date: Date,
    tx: Prisma.TransactionClient,
  ) {
    const slot = await tx.classSlot.findFirst({
      where: { id: slotId, dojoId, archivedAt: null },
    });
    if (!slot) throw new BadRequestException('La clase ya no está disponible');
    if (await isSessionSuspended(tx, dojoId, date, slotId))
      throw new BadRequestException(
        'Esta sesión está suspendida. Elige otra fecha o clase',
      );
    if (slot.weekday !== (date.getUTCDay() || 7))
      throw new BadRequestException('La clase no corresponde al día elegido');
    return slot;
  }

  async create(dojoId: string, actorId: string, dto: CreateAbsenceNoticeDto) {
    const studentId = dto.studentId ?? actorId;
    await this.assertFamily(dojoId, studentId, actorId);
    const date = noticeDay(dto.date);
    const reason = dto.reason.trim();
    if (reason.length < 3)
      throw new BadRequestException('Explica el motivo de la ausencia');
    if (Boolean(dto.makeupDate) !== Boolean(dto.makeupSlotId))
      throw new BadRequestException('Elige fecha y clase de recuperación');
    const makeupDate = dto.makeupDate ? noticeDay(dto.makeupDate) : null;
    const slotId = dto.slotId ?? '';
    const payloadHash = createHash('sha256')
      .update(
        JSON.stringify({
          dojoId,
          studentId,
          date: dto.date,
          slotId,
          reason,
          makeupDate: dto.makeupDate ?? null,
          makeupSlotId: dto.makeupSlotId || null,
        }),
      )
      .digest('hex');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR SHARE`;
      if (dto.clientRequestId) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${dto.clientRequestId}, 0))`;
        const receipt = await tx.classRequestSubmission.findUnique({
          where: { id: dto.clientRequestId },
        });
        if (receipt) {
          if (
            receipt.actorId !== actorId ||
            receipt.dojoId !== dojoId ||
            receipt.studentId !== studentId ||
            receipt.payloadHash !== payloadHash
          )
            throw new ConflictException(
              'Este envío ya fue usado para otro aviso',
            );
          // A lost response may be retried after review or cancellation. Return its current state, never reopen it.
          return tx.absenceNotice.findUniqueOrThrow({
            where: { id: receipt.noticeId },
            include,
          });
        }
      }
      if (!(await eligibleOn(tx, dojoId, studentId, dto.date)))
        throw new ConflictException(
          'El alumno está en pausa o con retiro confirmado para la fecha de ausencia.',
        );
      if (
        dto.makeupDate &&
        !(await eligibleOn(tx, dojoId, studentId, dto.makeupDate))
      )
        throw new ConflictException(
          'La recuperación coincide con una pausa o retiro del alumno.',
        );
      const key = JSON.stringify([dojoId, studentId, dto.date, slotId]);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
      if (slotId) {
        const slot = await this.slot(dojoId, slotId, date, tx);
        if (slot.rosterConfigured && !slot.studentIds.includes(studentId))
          throw new BadRequestException(
            'El alumno no está asignado a esa clase',
          );
      }
      if (makeupDate) {
        if (makeupDate < date || dto.makeupDate! < nowInChile().date)
          throw new BadRequestException(
            'La recuperación debe ser posterior a la ausencia y no puede estar en el pasado',
          );
        if (dto.date === dto.makeupDate && slotId === dto.makeupSlotId)
          throw new BadRequestException('Elige otra sesión para recuperar');
        await this.slot(dojoId, dto.makeupSlotId!, makeupDate, tx);
      }
      const where = {
        dojoId_studentId_date_slotId: { dojoId, studentId, date, slotId },
      };
      const existing = await tx.absenceNotice.findUnique({ where });
      const data = {
        reason,
        createdById: actorId,
        status: 'PENDING' as const,
        reviewedById: null,
        reviewNote: null,
        makeupDate,
        makeupSlotId: dto.makeupSlotId || null,
        makeupStatus: makeupDate ? ('REQUESTED' as const) : ('NONE' as const),
        makeupQueuedAt: null,
      };
      let saved;
      if (existing) {
        const restored = await tx.absenceNotice.updateMany({
          where: { id: existing.id, status: 'CANCELLED' },
          data,
        });
        if (!restored.count)
          throw new ConflictException(
            'Ya existe un aviso para ese alumno y sesión',
          );
        saved = await tx.absenceNotice.findUniqueOrThrow({ where, include });
      } else {
        saved = await tx.absenceNotice.create({
          data: { dojoId, studentId, date, slotId, ...data },
          include,
        });
      }
      if (dto.clientRequestId)
        await tx.classRequestSubmission.create({
          data: {
            id: dto.clientRequestId,
            actorId,
            dojoId,
            studentId,
            payloadHash,
            noticeId: saved.id,
          },
        });
      return saved;
    });
  }

  private async lockedNotice(
    tx: Prisma.TransactionClient,
    dojoId: string,
    id: string,
    expectedSlot: string | null,
  ) {
    await lockMakeupSlot(tx, dojoId, expectedSlot);
    await tx.$queryRaw`SELECT "id" FROM "AbsenceNotice" WHERE "id" = ${id} AND "dojoId" = ${dojoId} FOR UPDATE`;
    const notice = await tx.absenceNotice.findFirst({
      where: { id, dojoId },
      include,
    });
    if (!notice) throw new NotFoundException('El aviso no existe');
    if (notice.makeupSlotId !== expectedSlot)
      throw new ConflictException(
        'El aviso cambió. Actualiza la lista y vuelve a intentarlo.',
      );
    return notice;
  }
  async cancel(dojoId: string, id: string, actorId: string) {
    const reference = await this.prisma.absenceNotice.findFirst({
      where: { id, dojoId },
    });
    if (!reference) throw new NotFoundException('El aviso no existe');
    await this.assertFamily(dojoId, reference.studentId, actorId);
    return this.prisma.$transaction(async (tx) => {
      const notice = await this.lockedNotice(
        tx,
        dojoId,
        id,
        reference.makeupSlotId,
      );
      const updated = await tx.absenceNotice.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          makeupStatus: 'CANCELLED',
          makeupQueuedAt: null,
        },
        include,
      });
      await queueMakeupNotification(tx, notice, updated);
      if (notice.makeupSlotId)
        await promoteSlotMakeups(tx, dojoId, notice.makeupSlotId, actorId);
      return updated;
    });
  }
  async review(
    dojoId: string,
    id: string,
    actorId: string,
    dto: ReviewAbsenceNoticeDto,
  ) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const reference = await this.prisma.absenceNotice.findFirst({
      where: { id, dojoId },
    });
    if (!reference) throw new NotFoundException('El aviso no existe');
    return this.prisma.$transaction(async (tx) => {
      const notice = await this.lockedNotice(
        tx,
        dojoId,
        id,
        reference.makeupSlotId,
      );
      if (notice.status === 'CANCELLED')
        throw new BadRequestException(
          'Este aviso fue cancelado por la familia',
        );
      await this.authz.assertStudentInDojo(notice.studentId, dojoId);
      const wantsMakeup =
        dto.status === 'JUSTIFIED' && notice.makeupDate && notice.makeupSlotId;
      if (wantsMakeup) {
        if (
          !(await eligibleOn(tx, dojoId, notice.studentId, notice.makeupDate!))
        )
          throw new ConflictException(
            'La recuperación coincide con una pausa o retiro del alumno.',
          );
        if (notice.makeupDate!.toISOString().slice(0, 10) < nowInChile().date)
          throw new BadRequestException('La fecha de recuperación ya pasó');
        await this.slot(dojoId, notice.makeupSlotId!, notice.makeupDate!, tx);
        const absent = await tx.absenceNotice.findFirst({
          where: {
            dojoId,
            studentId: notice.studentId,
            date: notice.makeupDate!,
            slotId: { in: ['', notice.makeupSlotId!] },
            status: 'JUSTIFIED',
            id: { not: id },
          },
        });
        if (
          absent ||
          (notice.date.toISOString().slice(0, 10) ===
            notice.makeupDate!.toISOString().slice(0, 10) &&
            !notice.slotId)
        )
          throw new BadRequestException(
            'El alumno tiene una ausencia justificada en la sesión de recuperación',
          );
        const duplicate = await tx.absenceNotice.findFirst({
          where: {
            dojoId,
            studentId: notice.studentId,
            makeupDate: notice.makeupDate!,
            makeupSlotId: notice.makeupSlotId!,
            makeupStatus: 'CONFIRMED',
            id: { not: id },
          },
        });
        if (duplicate)
          throw new ConflictException(
            'El alumno ya tiene una recuperación confirmada en esa sesión',
          );
      }
      await tx.absenceNotice.update({
        where: { id },
        data: {
          status: dto.status,
          reviewedById: actorId,
          reviewNote:
            dto.note === undefined
              ? notice.reviewNote
              : dto.note?.trim() || null,
          makeupStatus: wantsMakeup
            ? notice.makeupStatus === 'CONFIRMED'
              ? 'CONFIRMED'
              : 'WAITLISTED'
            : notice.makeupDate
              ? 'CANCELLED'
              : 'NONE',
          makeupQueuedAt: wantsMakeup
            ? (notice.makeupQueuedAt ?? new Date())
            : null,
        },
      });
      if (notice.makeupSlotId)
        await promoteSlotMakeups(tx, dojoId, notice.makeupSlotId, actorId);
      const updated = await tx.absenceNotice.findUniqueOrThrow({
        where: { id },
        include,
      });
      // Confirmation is already enqueued by FIFO promotion; other reviewed changes are queued here.
      if (updated.makeupStatus !== 'CONFIRMED')
        await queueMakeupNotification(tx, notice, updated);
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'ABSENCE_NOTICE',
          entityId: id,
          action: 'ABSENCE_REVIEWED',
          summary:
            `${notice.student.name} · Ausencia ${notice.date.toISOString().slice(0, 10)}: ${dto.status === 'JUSTIFIED' ? 'justificada' : 'rechazada'}${notice.makeupDate ? ` · Recuperación: ${updated.makeupStatus === 'CONFIRMED' ? 'confirmada' : updated.makeupStatus === 'WAITLISTED' ? 'en espera' : 'cancelada'}` : ''}`.slice(
              0,
              400,
            ),
        },
      });
      return updated;
    });
  }
}
