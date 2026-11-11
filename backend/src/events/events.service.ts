import { syncResourceCalendar } from '../workflow/resource-calendar';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DojoRole, UserRole } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { parseDay } from '../finance/finance.util';
import { PrismaService } from '../prisma/prisma.service';
import { CreateEventDto, UpdateEventDto } from './dto/event.dto';
import { emptyToNull, isUpcomingDate, todayInChile } from './events.util';

export type PublicDojoEvent = {
  id: string;
  dojoId: string;
  title: string;
  body: string;
  date: string;
  time: string | null;
  place: string | null;
  createdAt: string;
  updatedAt: string;
  registrationEnabled?: true;
};

type EventRow = {
  id: string;
  dojoId: string;
  title: string;
  body: string;
  date: Date;
  time: string | null;
  place: string | null;
  createdAt: Date;
  updatedAt: Date;
  registrationCapacity?: number | null;
};

function toPublic(row: EventRow): PublicDojoEvent {
  return {
    id: row.id,
    dojoId: row.dojoId,
    title: row.title,
    body: row.body,
    date: row.date.toISOString().slice(0, 10),
    time: row.time,
    place: row.place,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(row.registrationCapacity != null ? { registrationEnabled: true } : {}),
  };
}

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async listForDojo(dojoId: string, userId: string, upcoming?: boolean) {
    await this.assertMember(userId, dojoId);
    const rows = await this.prisma.dojoEvent.findMany({
      where: { dojoId },
      orderBy: [{ date: 'asc' }, { time: 'asc' }],
    });
    const mapped = rows.map(toPublic);
    if (!upcoming) return mapped;
    const today = todayInChile();
    return mapped.filter((item) => isUpcomingDate(item.date, today));
  }

  async listMine(userId: string) {
    const memberships = await this.prisma.dojoMembership.findMany({
      where: { userId, role: DojoRole.STUDENT },
      select: { dojoId: true, dojo: { select: { id: true, name: true } } },
    });
    if (!memberships.length) return [];

    const today = todayInChile();
    const rows = await this.prisma.dojoEvent.findMany({
      where: {
        dojoId: { in: memberships.map((item) => item.dojoId) },
        date: { gte: parseDay(today) },
      },
      orderBy: [{ date: 'asc' }, { time: 'asc' }],
    });

    const byDojo = new Map<string, PublicDojoEvent[]>();
    for (const row of rows) {
      const list = byDojo.get(row.dojoId) ?? [];
      list.push(toPublic(row));
      byDojo.set(row.dojoId, list);
    }

    return memberships
      .map((item) => ({
        dojoId: item.dojo.id,
        dojoName: item.dojo.name,
        events: byDojo.get(item.dojo.id) ?? [],
      }))
      .filter((block) => block.events.length > 0);
  }

  async create(dojoId: string, userId: string, dto: CreateEventDto) {
    await this.assertStaff(userId, dojoId);
    const title = dto.title.trim();
    if (!title) throw new BadRequestException('El título es obligatorio');

    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { id: true },
    });
    if (!dojo) throw new NotFoundException('Dojo no existe');

    const row = await this.prisma.dojoEvent.create({
      data: {
        dojoId,
        title,
        body: (dto.body ?? '').trim(),
        date: parseDay(dto.date),
        time: emptyToNull(dto.time),
        place: emptyToNull(dto.place),
        createdById: userId,
      },
    });
    return toPublic(row);
  }

  async update(
    dojoId: string,
    eventId: string,
    userId: string,
    dto: UpdateEventDto,
  ) {
    await this.assertStaff(userId, dojoId);
    const data: {
      title?: string;
      body?: string;
      date?: Date;
      time?: string | null;
      place?: string | null;
    } = {};

    if (dto.title != null) {
      const title = dto.title.trim();
      if (!title) throw new BadRequestException('El título es obligatorio');
      data.title = title;
    }
    if (dto.body != null) data.body = dto.body.trim();
    if (dto.date != null) data.date = parseDay(dto.date);
    if (dto.time !== undefined) data.time = emptyToNull(dto.time);
    if (dto.place !== undefined) data.place = emptyToNull(dto.place);

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      const existing = await tx.dojoEvent.findFirst({
        where: { id: eventId, dojoId },
      });
      if (!existing) throw new NotFoundException('El evento no existe');
      if (
        existing.registrationCapacity != null &&
        (data.date || data.time !== undefined)
      ) {
        const registered = await tx.eventRegistration.count({
          where: { eventId, status: { not: 'CANCELLED' } },
        });
        if (
          registered &&
          ((data.date && data.date.getTime() !== existing.date.getTime()) ||
            (data.time !== undefined && data.time !== existing.time))
        )
          throw new ConflictException(
            'Conserva la fecha y hora del evento porque ya tiene inscripciones.',
          );
      }
      const row = await tx.dojoEvent.update({ where: { id: eventId }, data });
      const booked = await tx.classResourcePlan.count({
        where: { dojoId, eventId, cancelledFrom: null },
      });
      if (booked) {
        const today = todayInChile();
        if (
          row.date < new Date(today) ||
          row.date.getTime() > Date.parse(today) + 366 * 86400000
        )
          throw new BadRequestException(
            'Retira la reserva antes de mover una actividad fuera del período de planificación.',
          );
        await tx.classResourcePlan.updateMany({
          where: { dojoId, eventId, cancelledFrom: null },
          data: {
            startDate: row.date,
            endDate: row.date,
            version: randomUUID(),
          },
        });
        await syncResourceCalendar(tx, dojoId);
      }
      return toPublic(row);
    });
  }

  async remove(dojoId: string, eventId: string, userId: string) {
    await this.assertStaff(userId, dojoId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      const event = await tx.dojoEvent.findFirst({
        where: { id: eventId, dojoId },
        select: { registrationCapacity: true },
      });
      if (!event) throw new NotFoundException('El evento no existe');
      if (
        event.registrationCapacity != null &&
        (await tx.eventRegistration.count({
          where: { eventId, status: { not: 'CANCELLED' } },
        }))
      )
        throw new ConflictException(
          'El evento tiene inscripciones. Puedes cerrar las inscripciones y conservar el registro.',
        );
      await tx.dojoEvent.delete({ where: { id: eventId } });
    });
    return { ok: true };
  }

  private async assertStaff(userId: string, dojoId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role === UserRole.ADMIN) return;
    await this.authz.assertDojoRole(userId, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
  }

  private async assertMember(userId: string, dojoId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role === UserRole.ADMIN) return;
    await this.authz.assertUserInDojo(userId, dojoId);
  }
}
