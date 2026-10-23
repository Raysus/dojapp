import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { nowInChile } from '../schedule/schedule.util';
import { SaveClassClosureDto } from './dto/class-closure.dto';

function day(value: string) {
  const result = new Date(value);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(result.getTime()) ||
    result.toISOString().slice(0, 10) !== value
  )
    throw new BadRequestException('Fecha inválida');
  return result;
}
const include = { closedBy: { select: { name: true } } };
// Receipt metadata and payload hashes are never part of the public view.
const view = <T extends { requestId: string; payloadHash: string }>(
  row: T | null,
) => {
  if (!row) return null;
  const publicRow = { ...row } as Partial<T>;
  delete publicRow.requestId;
  delete publicRow.payloadHash;
  return publicRow as Omit<T, 'requestId' | 'payloadHash'>;
};

@Injectable()
export class ClassClosureService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async get(dojoId: string, actorId: string, date: string, slotId = '') {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const selected = day(date);
    if (
      slotId &&
      !(await this.prisma.classSlot.findFirst({
        where: { id: slotId, dojoId },
      }))
    )
      throw new NotFoundException('La clase no existe');
    const [current, previous] = await Promise.all([
      this.prisma.classClosure.findUnique({
        where: { dojoId_slotId_date: { dojoId, slotId, date: selected } },
        include,
      }),
      this.prisma.classClosure.findFirst({
        where: { dojoId, slotId, date: { lt: selected } },
        orderBy: { date: 'desc' },
        include,
      }),
    ]);
    return { current: view(current), previous: view(previous) };
  }

  async save(dojoId: string, actorId: string, dto: SaveClassClosureDto) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const date = day(dto.date);
    if (dto.date > nowInChile().date)
      throw new BadRequestException('No se puede cerrar una clase futura');
    const slotId = dto.slotId ?? '';
    const content = {
      worked: dto.worked.trim(),
      nextClass: dto.nextClass.trim(),
      notes: dto.notes.trim(),
    };
    if (!content.worked)
      throw new BadRequestException('Indica el contenido trabajado');
    const payloadHash = createHash('sha256')
      .update(
        JSON.stringify({
          ...content,
          expectedVersion: dto.expectedVersion ?? null,
        }),
      )
      .digest('hex');
    const conflict = () =>
      new ConflictException({
        code: 'CLASS_CLOSURE_CONFLICT',
        message:
          'El cierre cambió en otro dispositivo. Revisa el cierre recibido antes de guardar tu revisión.',
      });
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(['closure', dojoId, slotId, dto.date])}, 0))`;
      const key = { dojoId, slotId, date };
      const where = { dojoId_slotId_date: key };
      const current = await tx.classClosure.findUnique({ where, include });
      if (current?.requestId === dto.requestId) {
        if (
          current.closedById !== actorId ||
          current.payloadHash !== payloadHash
        )
          throw conflict();
        return view(current)!;
      }
      if ((current?.version ?? null) !== (dto.expectedVersion ?? null))
        throw conflict();
      const slot = slotId
        ? await tx.classSlot.findFirst({ where: { id: slotId, dojoId } })
        : null;
      if (slotId && !slot) throw new NotFoundException('La clase no existe');
      if (slot && slot.weekday !== (date.getUTCDay() || 7))
        throw new BadRequestException('La clase no corresponde a esta fecha');
      const [members, records, makeups, absences, plan] = await Promise.all([
        tx.dojoMembership.findMany({
          where: { dojoId, role: DojoRole.STUDENT },
          select: { userId: true },
        }),
        tx.attendance.findMany({
          where: key,
          select: { userId: true, present: true, late: true },
        }),
        slotId
          ? tx.absenceNotice.findMany({
              where: {
                dojoId,
                makeupDate: date,
                makeupSlotId: slotId,
                status: 'JUSTIFIED',
                makeupStatus: 'CONFIRMED',
              },
              select: { studentId: true },
            })
          : [],
        tx.absenceNotice.findMany({
          where: {
            dojoId,
            date,
            slotId: slotId ? { in: ['', slotId] } : '',
            status: 'JUSTIFIED',
          },
          select: { studentId: true },
        }),
        tx.classPlanDay.findUnique({
          where,
          include: { plan: { select: { title: true } } },
        }),
      ]);
      const recovery = new Set(makeups.map((row) => row.studentId));
      const roster = members.filter(
        (row) =>
          !slot?.rosterConfigured ||
          slot.studentIds.includes(row.userId) ||
          recovery.has(row.userId),
      );
      const byId = new Map(records.map((row) => [row.userId, row]));
      // Require every mark to have reached the school; unsaved defaults cannot silently close a class.
      if (roster.some((row) => !byId.has(row.userId)))
        throw new ConflictException({
          code: 'CLASS_ATTENDANCE_PENDING',
          message:
            'Guarda y sincroniza la lista completa antes de cerrar la clase.',
        });
      const present = roster.filter(
        (row) => byId.get(row.userId)?.present || byId.get(row.userId)?.late,
      );
      const absent = new Set(absences.map((row) => row.studentId));
      const summary = {
        total: roster.length,
        present: present.length,
        absent: roster.length - present.length,
        late: roster.filter((row) => byId.get(row.userId)?.late).length,
        justifiedAbsent: roster.filter(
          (row) =>
            absent.has(row.userId) &&
            !byId.get(row.userId)?.present &&
            !byId.get(row.userId)?.late,
        ).length,
        makeupExpected: roster.filter((row) => recovery.has(row.userId)).length,
        makeupPresent: present.filter((row) => recovery.has(row.userId)).length,
      };
      const data = {
        ...content,
        summary,
        planTitle: plan?.plan.title ?? null,
        requestId: dto.requestId,
        payloadHash,
        closedById: actorId,
        closedAt: new Date(),
        version: (current?.version ?? 0) + 1,
      };
      const saved = current
        ? await tx.classClosure.update({ where, data, include })
        : await tx.classClosure.create({ data: { ...key, ...data }, include });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'CLASS_CLOSURE',
          entityId: saved.id,
          action: current ? 'CLASS_CLOSURE_REVISED' : 'CLASS_CLOSED',
          summary:
            `${dto.date} · ${slot?.name ?? 'Lista del día'} · ${summary.present}/${summary.total} presentes · Revisión ${saved.version}`.slice(
              0,
              400,
            ),
        },
      });
      return view(saved)!;
    });
  }
}
