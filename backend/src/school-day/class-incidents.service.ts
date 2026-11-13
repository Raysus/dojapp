import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  continuityAudit,
  schoolLock,
  staffAccess,
  validDay,
} from '../school-management/continuity-access';
import {
  CreateClassIncidentDto,
  ReviewClassIncidentDto,
} from './school-management-tools.dto';

const retentionMs = 180 * 24 * 60 * 60 * 1000;
const incidentFields = {
  id: true,
  occurredOn: true,
  className: true,
  category: true,
  facts: true,
  actionTaken: true,
  followUp: true,
  nextReviewOn: true,
  version: true,
  closedAt: true,
} satisfies Prisma.ClassIncidentSelect;

function incidentView(
  row: Prisma.ClassIncidentGetPayload<{ select: typeof incidentFields }>,
) {
  return {
    ...row,
    occurredOn: row.occurredOn.toISOString().slice(0, 10),
    nextReviewOn: row.nextReviewOn?.toISOString().slice(0, 10) ?? null,
  };
}

@Injectable()
export class ClassIncidentsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ClassIncidentsService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.JEST_WORKER_ID) return;
    const run = () =>
      void this.prune().catch(() =>
        this.logger.error('No se pudieron depurar los incidentes vencidos.'),
      );
    this.timer = setInterval(run, 24 * 60 * 60 * 1000);
    this.timer.unref();
    run();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  prune(now = Date.now()) {
    return this.prisma.classIncident.deleteMany({
      where: { closedAt: { lte: new Date(now - retentionMs) } },
    });
  }

  list(dojoId: string, actor: string, closed: boolean, page: number) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actor, true);
      const rows = await tx.classIncident.findMany({
        where: {
          dojoId,
          closedAt: closed ? { gt: new Date(Date.now() - retentionMs) } : null,
        },
        orderBy: [{ occurredOn: 'desc' }, { id: 'desc' }],
        select: incidentFields,
        skip: (page - 1) * 25,
        take: 26,
      });
      return {
        rows: rows.slice(0, 25).map(incidentView),
        more: rows.length > 25,
      };
    });
  }

  create(dojoId: string, actor: string, dto: CreateClassIncidentDto) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      const occurredOn = validDay(dto.occurredOn);
      if (
        dto.occurredOn > nowInChile().date ||
        dto.facts.trim().length < 3 ||
        dto.actionTaken.trim().length < 3
      )
        throw new BadRequestException(
          'Indica la fecha, lo ocurrido y la medida tomada.',
        );
      const fields = {
        dojoId,
        occurredOn,
        category: dto.category,
        facts: dto.facts.trim(),
        actionTaken: dto.actionTaken.trim(),
        slotId: dto.slotId ?? null,
      };
      const existing = await tx.classIncident.findUnique({
        where: { id: dto.requestId },
        select: {
          id: true,
          dojoId: true,
          occurredOn: true,
          category: true,
          facts: true,
          actionTaken: true,
          slotId: true,
        },
      });
      if (existing) {
        if (
          existing.dojoId !== dojoId ||
          existing.occurredOn.getTime() !== occurredOn.getTime() ||
          existing.category !== fields.category ||
          existing.facts !== fields.facts ||
          existing.actionTaken !== fields.actionTaken ||
          existing.slotId !== fields.slotId
        )
          throw new ConflictException(
            'El identificador pertenece a otro registro.',
          );
        return { id: existing.id };
      }
      const slot = dto.slotId
        ? await tx.classSlot.findFirst({
            where: { id: dto.slotId, dojoId },
            select: { name: true },
          })
        : null;
      if (dto.slotId && !slot)
        throw new BadRequestException('El grupo no pertenece a esta escuela.');
      const row = await tx.classIncident.create({
        data: {
          ...fields,
          id: dto.requestId,
          className: slot?.name ?? null,
          followUp: '',
        },
        select: { id: true },
      });
      await continuityAudit(
        tx,
        dojoId,
        actor,
        'class_incident',
        row.id,
        'CLASS_INCIDENT_CREATED',
        'Registró un incidente de clase',
      );
      return row;
    });
  }

  review(
    dojoId: string,
    id: string,
    actor: string,
    dto: ReviewClassIncidentDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      const row = await tx.classIncident.findFirst({
        where: { id, dojoId },
        select: {
          version: true,
          closedAt: true,
          followUp: true,
          nextReviewOn: true,
        },
      });
      if (
        !row ||
        (row.closedAt && row.closedAt.getTime() <= Date.now() - retentionMs)
      )
        throw new NotFoundException('Incidente no encontrado.');
      const followUp = dto.followUp.trim();
      const nextReviewOn = dto.close
        ? null
        : validDay(dto.nextReviewOn ?? '', true);
      if (followUp.length < 3)
        throw new BadRequestException(
          'Describe el seguimiento o la resolución.',
        );
      if (
        row.version === dto.version + 1 &&
        Boolean(row.closedAt) === dto.close &&
        row.followUp === followUp &&
        row.nextReviewOn?.getTime() === nextReviewOn?.getTime()
      )
        return { ok: true };
      if (row.closedAt || row.version !== dto.version)
        throw new ConflictException(
          'El incidente cambió. Actualiza el registro.',
        );
      await tx.classIncident.update({
        where: { id },
        data: {
          followUp,
          nextReviewOn,
          closedAt: dto.close ? new Date() : null,
          version: { increment: 1 },
        },
      });
      await continuityAudit(
        tx,
        dojoId,
        actor,
        'class_incident',
        id,
        dto.close ? 'CLASS_INCIDENT_CLOSED' : 'CLASS_INCIDENT_REVIEWED',
        dto.close
          ? 'Cerró un incidente de clase'
          : 'Actualizó el seguimiento de un incidente de clase',
      );
      return { ok: true };
    });
  }
}
