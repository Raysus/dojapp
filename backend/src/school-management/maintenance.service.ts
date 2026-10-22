import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMaintenanceStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  continuityAudit,
  schoolLock,
  staffAccess,
  validDay,
} from './continuity-access';
import type {
  MaintenanceCreateDto,
  MaintenanceListDto,
  MaintenanceUpdateDto,
} from './maintenance.dto';

const PAGE_SIZE = 100;
const HISTORY_SIZE = 50;
const terminal = (status: string) =>
  status === 'RESOLVED' || status === 'CANCELLED';
@Injectable()
export class MaintenanceService {
  constructor(private readonly prisma: PrismaService) {}

  private async responsible(
    tx: Prisma.TransactionClient,
    dojoId: string,
    id?: string | null,
  ) {
    if (!id) return null;
    await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${id} FOR SHARE`;
    const membership = await tx.dojoMembership.findUnique({
      where: { userId_dojoId: { dojoId, userId: id } },
    });
    if (!membership || !['PROFESSOR', 'INSTRUCTOR'].includes(membership.role))
      throw new BadRequestException(
        'El responsable debe pertenecer al equipo docente actual de esta escuela',
      );
    return id;
  }

  private fields(body: MaintenanceCreateDto | MaintenanceUpdateDto) {
    const title = body.title.trim(),
      description = body.description.trim();
    if (
      title.length < 3 ||
      title.length > 120 ||
      description.length < 3 ||
      description.length > 2000
    )
      throw new BadRequestException(
        'Describe la incidencia con un título y detalle válidos',
      );
    if (
      !Number.isInteger(body.costClp) ||
      body.costClp < 0 ||
      body.costClp > 2000000000
    )
      throw new BadRequestException(
        'El costo debe ser un monto entero en pesos, desde 0 hasta 2.000.000.000',
      );
    return {
      title,
      description,
      costClp: body.costClp,
      reviewDate: body.reviewDate ? validDay(body.reviewDate) : null,
    };
  }

  async board(dojoId: string, actorId: string, query: MaintenanceListDto = {}) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actorId);
      const status = query.status ?? 'ACTIVE';
      const where: Prisma.StockMaintenanceWhereInput = {
        dojoId,
        ...(status === 'ACTIVE'
          ? { status: { in: ['OPEN', 'IN_PROGRESS'] } }
          : status === 'ALL'
            ? {}
            : { status: status as StockMaintenanceStatus }),
      };
      if (
        query.cursor &&
        !(await tx.stockMaintenance.findFirst({
          where: { ...where, id: query.cursor },
          select: { id: true },
        }))
      )
        throw new BadRequestException(
          'La lista cambió. Vuelve a la primera página.',
        );
      const rows = await tx.stockMaintenance.findMany({
        where,
        include: {
          item: { select: { id: true, name: true, archivedAt: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: PAGE_SIZE + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      });
      const items = await tx.stockItem.findMany({
        where: { dojoId, archivedAt: null },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, category: true },
        take: 1000,
      });
      const staff = await tx.dojoMembership.findMany({
        where: { dojoId, role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
        select: { userId: true, user: { select: { name: true } } },
        orderBy: { user: { name: 'asc' } },
      });
      return {
        rows: rows.slice(0, PAGE_SIZE),
        nextCursor: rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].id : null,
        items,
        staff: staff.map((s) => ({ id: s.userId, name: s.user.name })),
      };
    });
  }

  async history(dojoId: string, actorId: string, id: string, cursor?: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actorId);
      const row = await tx.stockMaintenance.findFirst({
        where: { id, dojoId },
        select: { id: true },
      });
      if (!row) throw new NotFoundException('Incidencia no encontrada');
      if (
        cursor &&
        !(await tx.stockMaintenanceHistory.findFirst({
          where: { id: cursor, maintenanceId: id },
          select: { id: true },
        }))
      )
        throw new BadRequestException('La página del historial no es válida');
      const rows = await tx.stockMaintenanceHistory.findMany({
        where: { maintenanceId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: HISTORY_SIZE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      return {
        rows: rows.slice(0, HISTORY_SIZE),
        nextCursor:
          rows.length > HISTORY_SIZE ? rows[HISTORY_SIZE - 1].id : null,
      };
    });
  }

  async create(dojoId: string, actorId: string, body: MaintenanceCreateDto) {
    const data = this.fields(body);
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId);
      await tx.$queryRaw`SELECT "id" FROM "StockItem" WHERE "id"=${body.itemId} AND "dojoId"=${dojoId} FOR UPDATE`;
      const item = await tx.stockItem.findFirst({
        where: { id: body.itemId, dojoId, archivedAt: null },
      });
      if (!item)
        throw new NotFoundException(
          'El artículo no está disponible en este inventario',
        );
      const assignedToId = await this.responsible(
        tx,
        dojoId,
        body.assignedToId,
      );
      const row = await tx.stockMaintenance.create({
        data: {
          dojoId,
          itemId: item.id,
          ...data,
          assignedToId,
          createdById: actorId,
        },
      });
      const actor = await tx.user.findUniqueOrThrow({
        where: { id: actorId },
        select: { name: true },
      });
      await tx.stockMaintenanceHistory.create({
        data: {
          maintenanceId: row.id,
          actorId,
          actorName: actor.name,
          action: 'CREATED',
          note: 'Incidencia registrada',
          changes: {
            title: { from: null, to: data.title },
            description: { from: null, to: data.description },
            status: { from: null, to: 'OPEN' },
            assignedToId: { from: null, to: assignedToId },
            reviewDate: { from: null, to: body.reviewDate || null },
            costClp: { from: null, to: data.costClp },
          },
        },
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'StockMaintenance',
        row.id,
        'MAINTENANCE_CREATED',
        'Incidencia de equipamiento registrada',
      );
      return { id: row.id };
    });
  }

  async update(
    dojoId: string,
    actorId: string,
    id: string,
    body: MaintenanceUpdateDto,
  ) {
    const data = this.fields(body),
      note = body.note.trim();
    if (note.length < 3 || note.length > 1000)
      throw new BadRequestException(
        'Explica la acción realizada en una nota de 3 a 1000 caracteres',
      );
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId);
      const ref = await tx.stockMaintenance.findFirst({
        where: { id, dojoId },
        select: { itemId: true },
      });
      if (!ref) throw new NotFoundException('Incidencia no encontrada');
      await tx.$queryRaw`SELECT "id" FROM "StockItem" WHERE "id"=${ref.itemId} AND "dojoId"=${dojoId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "StockMaintenance" WHERE "id"=${id} AND "dojoId"=${dojoId} FOR UPDATE`;
      const old = await tx.stockMaintenance.findFirstOrThrow({
        where: { id, dojoId },
      });
      if (old.updatedAt.toISOString() !== body.expectedUpdatedAt)
        throw new ConflictException(
          'Otra persona modificó esta incidencia. Actualiza la lista antes de guardar.',
        );
      if (
        terminal(old.status) &&
        old.status !== body.status &&
        body.status !== 'OPEN'
      )
        throw new BadRequestException(
          'Para retomar una incidencia cerrada, cambia primero su estado a Pendiente',
        );
      if (
        !['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'].includes(body.status)
      )
        throw new BadRequestException('El estado no es válido');
      const assignedToId = await this.responsible(
        tx,
        dojoId,
        body.assignedToId,
      );
      const changes: Record<
        string,
        { from: string | number | null; to: string | number | null }
      > = {};
      const previous = {
        title: old.title,
        description: old.description,
        status: old.status as string,
        assignedToId: old.assignedToId,
        reviewDate: old.reviewDate?.toISOString().slice(0, 10) ?? null,
        costClp: old.costClp,
      };
      const next = {
        title: data.title,
        description: data.description,
        status: body.status as string,
        assignedToId,
        reviewDate: body.reviewDate || null,
        costClp: data.costClp,
      };
      for (const field of Object.keys(previous) as (keyof typeof previous)[]) {
        if (previous[field] !== next[field])
          changes[field] = { from: previous[field], to: next[field] };
      }
      await tx.stockMaintenance.update({
        where: { id },
        data: {
          ...data,
          status: body.status,
          assignedToId,
          updatedAt: new Date(
            Math.max(Date.now(), old.updatedAt.getTime() + 1),
          ),
        },
      });
      const actor = await tx.user.findUniqueOrThrow({
        where: { id: actorId },
        select: { name: true },
      });
      await tx.stockMaintenanceHistory.create({
        data: {
          maintenanceId: id,
          actorId,
          actorName: actor.name,
          action: old.status !== body.status ? 'STATUS_CHANGED' : 'UPDATED',
          note,
          changes,
        },
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'StockMaintenance',
        id,
        'MAINTENANCE_UPDATED',
        'Seguimiento de equipamiento actualizado',
      );
      return { id };
    });
  }
}
