import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  continuityAudit,
  schoolLock,
  staffAccess,
  validDay,
} from '../school-management/continuity-access';
import { nowInChile } from '../schedule/schedule.util';
import {
  ConfirmPassBatchDto,
  PassBatchDto,
} from './school-management-tools.dto';

function passBatchInput(dto: PassBatchDto) {
  const ids = [...dto.ids].sort();
  if (dto.action === 'REVOKE') return { action: dto.action, ids };
  const startsOn = validDay(dto.startsOn ?? '');
  const endsOn = validDay(dto.endsOn ?? '');
  if (endsOn < startsOn)
    throw new BadRequestException(
      'El vencimiento debe ser igual o posterior al inicio.',
    );
  return { action: dto.action, ids, startsOn, endsOn, sessions: dto.sessions! };
}

function hash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

type BatchInput = ReturnType<typeof passBatchInput>;

@Injectable()
export class PassBatchesService {
  constructor(private readonly prisma: PrismaService) {}

  preview(dojoId: string, actor: string, dto: PassBatchDto) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      return this.inspect(tx, dojoId, passBatchInput(dto));
    });
  }

  apply(dojoId: string, actor: string, dto: ConfirmPassBatchDto) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      const input = passBatchInput(dto);
      const fingerprint = hash([actor, input, dto.preview]);
      const existing = await tx.schoolPassBatch.findUnique({
        where: { id: dto.requestId },
      });
      if (existing) {
        if (
          existing.dojoId !== dojoId ||
          existing.fingerprint !== fingerprint
        ) {
          throw new ConflictException(
            'El identificador pertenece a otra operación.',
          );
        }
        return { count: existing.count };
      }
      if (input.action === 'ISSUE') {
        await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId}
          AND "userId" IN (${Prisma.join(input.ids)}) AND "role"='STUDENT' ORDER BY "id" FOR SHARE`;
      }
      const preview = await this.inspect(tx, dojoId, input);
      if (!preview.ready || preview.preview !== dto.preview) {
        throw new ConflictException(
          'La selección cambió. Vuelve a revisar la vista previa.',
        );
      }

      let passIds = input.ids;
      if (input.action === 'ISSUE') {
        const rows = input.ids.map((studentId) => ({
          id: randomUUID(),
          dojoId,
          studentId,
          startsOn: input.startsOn,
          endsOn: input.endsOn,
          sessions: input.sessions,
        }));
        await tx.classPass.createMany({ data: rows });
        passIds = rows.map((row) => row.id);
      } else {
        await tx.classPass.updateMany({
          where: { dojoId, id: { in: passIds } },
          data: { revokedAt: new Date() },
        });
      }
      await tx.schoolPassBatch.create({
        data: { id: dto.requestId, dojoId, fingerprint, count: passIds.length },
      });
      await tx.auditEvent.createMany({
        data: passIds.map((entityId) => ({
          dojoId,
          actorId: actor,
          entity: 'class_pass',
          entityId,
          action: input.action === 'ISSUE' ? 'ISSUED' : 'REVOKED',
          summary:
            input.action === 'ISSUE'
              ? `Pase de ${input.sessions} clases asignado por lote`
              : 'Pase anulado por lote',
        })),
      });
      await continuityAudit(
        tx,
        dojoId,
        actor,
        'school_pass_batch',
        dto.requestId,
        input.action,
        `Operación confirmada para ${passIds.length} pases`,
      );
      return { count: passIds.length };
    });
  }

  private async inspect(
    tx: Prisma.TransactionClient,
    dojoId: string,
    input: BatchInput,
  ) {
    const rows =
      input.action === 'ISSUE'
        ? await this.issueRows(tx, dojoId, input)
        : await this.revokeRows(tx, dojoId, input.ids);
    return {
      rows,
      ready: rows.every((row) => !row.problem),
      preview: hash([dojoId, input, rows]),
    };
  }

  private async issueRows(
    tx: Prisma.TransactionClient,
    dojoId: string,
    input: Extract<BatchInput, { action: 'ISSUE' }>,
  ) {
    if (input.startsOn < new Date(nowInChile().date))
      throw new BadRequestException('La fecha de inicio ya pasó.');
    const [members, passes] = await Promise.all([
      tx.dojoMembership.findMany({
        where: { dojoId, role: 'STUDENT', userId: { in: input.ids } },
        select: { userId: true, user: { select: { name: true } } },
      }),
      tx.classPass.findMany({
        where: {
          dojoId,
          studentId: { in: input.ids },
          revokedAt: null,
          startsOn: { lte: input.endsOn },
          endsOn: { gte: input.startsOn },
        },
        select: { studentId: true },
      }),
    ]);
    const names = new Map(
      members.map((member) => [member.userId, member.user.name]),
    );
    const overlaps = new Set(passes.map((pass) => pass.studentId));
    return input.ids.map((id) => ({
      id,
      name: names.get(id) ?? 'Alumno no disponible',
      problem: !names.has(id)
        ? 'El alumno ya no pertenece a esta escuela.'
        : overlaps.has(id)
          ? 'Ya tiene un pase sin anular que coincide con el período.'
          : null,
    }));
  }

  private async revokeRows(
    tx: Prisma.TransactionClient,
    dojoId: string,
    ids: string[],
  ) {
    const passes = await tx.classPass.findMany({
      where: { dojoId, id: { in: ids } },
      select: {
        id: true,
        student: { select: { name: true } },
        sessions: true,
        endsOn: true,
        revokedAt: true,
        _count: { select: { uses: true } },
      },
    });
    const byId = new Map(passes.map((pass) => [pass.id, pass]));
    return ids.map((id) => {
      const pass = byId.get(id);
      return {
        id,
        name: pass
          ? `${pass.student.name} · ${pass.sessions} clases · vence ${pass.endsOn.toISOString().slice(0, 10)}`
          : 'Pase no disponible',
        problem: !pass
          ? 'El pase no pertenece a esta escuela.'
          : pass.revokedAt
            ? 'El pase ya está anulado.'
            : pass._count.uses
              ? 'El pase tiene clases usadas.'
              : null,
      };
    });
  }
}
