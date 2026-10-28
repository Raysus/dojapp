import { syncResourceCalendar } from '../workflow/resource-calendar';
import { Prisma } from '@prisma/client';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ChangeGroupDto, ReviewGroupDto } from './continuity.dto';
import {
  schoolLock,
  staffAccess,
  studentAccess,
  continuityAudit,
} from './continuity-access';
import {
  guardianManaged,
  assertParticipation,
} from '../authorization/student-access';
import { promoteSlotMakeups } from '../attendance/makeup-capacity';
import { nowInChile } from '../schedule/schedule.util';
@Injectable()
export class GroupChangesService {
  constructor(private readonly prisma: PrismaService) {}
  private async fits(
    tx: Prisma.TransactionClient,
    d: string,
    slot: { id: string; capacity: number | null },
    ids: string[],
    active: Set<string>,
  ) {
    if (slot.capacity === null) return true;
    if (ids.length > slot.capacity) return false;
    const today = new Date(nowInChile().date),
      [makeups, trials] = await Promise.all([
        tx.absenceNotice.findMany({
          where: {
            dojoId: d,
            makeupSlotId: slot.id,
            makeupDate: { gte: today },
            status: 'JUSTIFIED',
            makeupStatus: 'CONFIRMED',
            studentId: { notIn: ids },
          },
          select: { makeupDate: true, studentId: true },
        }),
        tx.enrollmentRequest.findMany({
          where: {
            dojoId: d,
            status: 'PENDING_REVIEW',
            verifiedAt: { not: null },
            trialSlotId: slot.id,
            trialReservedAt: { not: null },
            trialDate: { gte: today },
          },
          select: { trialDate: true },
        }),
      ]);
    const days = new Map<string, { students: Set<string>; trials: number }>();
    for (const m of makeups) {
      if (!active.has(m.studentId)) continue;
      const date = m.makeupDate!.toISOString(),
        day = days.get(date) ?? { students: new Set<string>(), trials: 0 };
      day.students.add(m.studentId);
      days.set(date, day);
    }
    for (const t of trials) {
      const date = t.trialDate!.toISOString(),
        day = days.get(date) ?? { students: new Set<string>(), trials: 0 };
      day.trials++;
      days.set(date, day);
    }
    return [...days.values()].every(
      (day) => ids.length + day.students.size + day.trials <= slot.capacity!,
    );
  }
  async list(d: string, s: string, a: string) {
    return this.prisma.$transaction(async (tx) => {
      await studentAccess(tx, d, s, a);
      const slots = await tx.classSlot.findMany({
        where: { dojoId: d, archivedAt: null },
        orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
      });
      const requests = await tx.groupChangeRequest.findMany({
        where: { dojoId: d, studentId: s },
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
      const actor = await tx.user.findUniqueOrThrow({
        where: { id: a },
        select: { birthDate: true, accessMode: true },
      });
      return {
        slots: slots.map((c) => ({
          id: c.id,
          name: c.name,
          weekday: c.weekday,
          startTime: c.startTime,
          endTime: c.endTime,
          assigned: !c.rosterConfigured || c.studentIds.includes(s),
        })),
        requests,
        canRequest: a !== s || !guardianManaged(actor),
      };
    });
  }
  async board(d: string, a: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, d, a);
      const [pending, recent] = await Promise.all([
        tx.groupChangeRequest.findMany({
          where: { dojoId: d, status: 'PENDING' },
          include: { student: { select: { name: true } } },
          orderBy: { createdAt: 'asc' },
        }),
        tx.groupChangeRequest.findMany({
          where: { dojoId: d, status: { not: 'PENDING' } },
          include: { student: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
      ]);
      const requests = [...pending, ...recent];
      const slots = await tx.classSlot.findMany({
        where: { dojoId: d },
        select: { id: true, name: true, weekday: true, startTime: true },
      });
      return { requests, slots };
    });
  }
  async request(d: string, s: string, a: string, b: ChangeGroupDto) {
    if (b.reason.trim().length < 3 || b.fromSlotId === b.toSlotId)
      throw new BadRequestException(
        'Elige grupos distintos y explica el motivo',
      );
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, d);
      await studentAccess(tx, d, s, a, true);
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${d} ORDER BY "id" FOR UPDATE`;
      if (
        await tx.groupChangeRequest.count({
          where: { dojoId: d, studentId: s, status: 'PENDING' },
        })
      )
        throw new ConflictException(
          'Ya hay una solicitud pendiente. Cancélala para cambiarla.',
        );
      const source = await tx.classSlot.findFirst({
          where: { id: b.fromSlotId, dojoId: d, archivedAt: null },
        }),
        target = await tx.classSlot.findFirst({
          where: { id: b.toSlotId, dojoId: d, archivedAt: null },
        });
      if (
        !source ||
        !target ||
        (source.rosterConfigured && !source.studentIds.includes(s)) ||
        !target.rosterConfigured ||
        target.studentIds.includes(s)
      )
        throw new ConflictException(
          'Los grupos ya no corresponden a la asignación actual',
        );
      const r = await tx.groupChangeRequest.create({
        data: {
          dojoId: d,
          studentId: s,
          requestedById: a,
          fromSlotId: source.id,
          toSlotId: target.id,
          reason: b.reason.trim(),
        },
      });
      await continuityAudit(
        tx,
        d,
        a,
        'GroupChangeRequest',
        r.id,
        'GROUP_CHANGE_REQUESTED',
        'Cambio de grupo solicitado',
      );
      return { id: r.id };
    });
  }
  async cancel(d: string, s: string, a: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, d);
      await studentAccess(tx, d, s, a, true);
      const r = await tx.groupChangeRequest.findFirst({
        where: { id, dojoId: d, studentId: s },
      });
      if (!r) throw new NotFoundException();
      if (r.status === 'CANCELLED') return { ok: true };
      if (r.status !== 'PENDING')
        throw new ConflictException('La solicitud ya fue revisada');
      await tx.groupChangeRequest.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
      await continuityAudit(
        tx,
        d,
        a,
        'GroupChangeRequest',
        id,
        'GROUP_CHANGE_CANCELLED',
        'Cambio de grupo cancelado',
      );
      return { ok: true };
    });
  }
  async review(d: string, a: string, id: string, b: ReviewGroupDto) {
    if (b.note.trim().length < 3)
      throw new BadRequestException('Explica la decisión');
    return this.prisma.$transaction(
      async (tx) => {
        await schoolLock(tx, d);
        await staffAccess(tx, d, a);
        await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${d} ORDER BY "id" FOR UPDATE`;
        const r = await tx.groupChangeRequest.findFirst({
          where: { id, dojoId: d },
        });
        if (!r) throw new NotFoundException();
        if (r.status === b.status) return { ok: true };
        if (
          r.status !== 'PENDING' ||
          r.updatedAt.toISOString() !== b.expectedUpdatedAt
        )
          throw new ConflictException(
            'La solicitud cambió. Actualiza la lista.',
          );
        if (b.status === 'APPROVED') {
          await studentAccess(tx, d, r.studentId, r.requestedById, true);
          await assertParticipation(tx, d, [r.studentId]);
          const source = await tx.classSlot.findFirst({
              where: { id: r.fromSlotId, dojoId: d, archivedAt: null },
            }),
            target = await tx.classSlot.findFirst({
              where: { id: r.toSlotId, dojoId: d, archivedAt: null },
            });
          if (
            !source ||
            !target ||
            (source.rosterConfigured &&
              !source.studentIds.includes(r.studentId)) ||
            !target.rosterConfigured ||
            target.studentIds.includes(r.studentId)
          )
            throw new ConflictException(
              'La asignación cambió. Rechaza la solicitud y coordina una nueva.',
            );
          const members = await tx.dojoMembership.findMany({
              where: { dojoId: d, role: 'STUDENT' },
              select: { userId: true },
            }),
            active = new Set(members.map((m) => m.userId));
          if (target.waitlistStudentIds.some((i) => active.has(i)))
            throw new ConflictException(
              'El grupo tiene una lista de espera previa. Revísala antes de aprobar.',
            );
          const targetIds = [
            ...new Set([
              ...target.studentIds.filter((i) => active.has(i)),
              r.studentId,
            ]),
          ];
          if (!(await this.fits(tx, d, target, targetIds, active)))
            throw new ConflictException(
              'No hay cupo compatible con las recuperaciones y pruebas reservadas. La solicitud sigue pendiente.',
            );
          const sourceIds = (
            source.rosterConfigured ? source.studentIds : [...active]
          ).filter((i) => i !== r.studentId && active.has(i));
          const waiting = source.waitlistStudentIds.filter(
            (i) => active.has(i) && i !== r.studentId && !sourceIds.includes(i),
          );
          let promote: string | undefined = waiting[0];
          if (
            promote &&
            !(await this.fits(tx, d, source, [...sourceIds, promote], active))
          )
            promote = undefined;
          if (promote) sourceIds.push(promote);
          await tx.classSlot.update({
            where: { id: source.id },
            data: {
              rosterConfigured: true,
              studentIds: sourceIds,
              waitlistStudentIds: waiting.filter((i) => i !== promote),
            },
          });
          await tx.classSlot.update({
            where: { id: target.id },
            data: {
              studentIds: targetIds,
              waitlistStudentIds: target.waitlistStudentIds.filter(
                (i) => i !== r.studentId,
              ),
            },
          });
          await promoteSlotMakeups(tx, d, source.id, a);
          await syncResourceCalendar(tx, d);
        }
        await tx.groupChangeRequest.update({
          where: { id },
          data: {
            status: b.status,
            reviewNote: b.note.trim(),
            reviewedById: a,
          },
        });
        await continuityAudit(
          tx,
          d,
          a,
          'GroupChangeRequest',
          id,
          'GROUP_CHANGE_REVIEWED',
          `Cambio de grupo: ${b.status}`,
        );
        return { ok: true };
      },
      { timeout: 15000 },
    );
  }
}
