import { syncResourceCalendar } from '../workflow/resource-calendar';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClassVacation, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import { SchoolOperationsService } from './school-operations.service';
import {
  CreateClassVacationDto,
  UpdateClassVacationDto,
  WithdrawClassVacationDto,
} from './class-vacations.dto';

const DAY = 86400000;
const toDay = (date: Date) => date.toISOString().slice(0, 10);
const conflict = () =>
  new ConflictException(
    'Otro dispositivo modificó este período. Actualiza el calendario antes de continuar.',
  );

function serialize(row: ClassVacation) {
  return {
    id: row.id,
    dojoId: row.dojoId,
    startDate: toDay(row.startDate),
    endDate: toDay(row.endDate),
    note: row.note,
    version: row.version,
    cancelledFrom: row.cancelledFrom ? toDay(row.cancelledFrom) : null,
  };
}

function date(value: string) {
  const parsed = new Date(value);
  if (
    !/^20\d{2}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(parsed.getTime()) ||
    toDay(parsed) !== value
  )
    throw new BadRequestException('Selecciona fechas válidas para el período');
  return parsed;
}

@Injectable()
export class ClassVacationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly operations: SchoolOperationsService,
  ) {}

  async list(dojoId: string, actorId: string) {
    await this.operations.reader(dojoId, actorId);
    const rows = await this.prisma.classVacation.findMany({
      where: {
        dojoId,
        endDate: { gte: new Date(nowInChile().date) },
        cancelledFrom: null,
      },
      orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
    });
    await this.operations.reader(dojoId, actorId);
    return rows.map(serialize);
  }

  private validate(dto: CreateClassVacationDto, current?: ClassVacation) {
    const today = nowInChile().date;
    const startDate = date(dto.startDate),
      endDate = date(dto.endDate),
      latest = new Date(today).getTime() + 366 * DAY;
    const started = current && toDay(current.startDate) < today;
    if (started && dto.startDate !== toDay(current.startDate))
      throw new BadRequestException(
        'El período ya comenzó. Conserva la fecha de inicio para mantener el historial.',
      );
    if (
      (!started && dto.startDate < today) ||
      dto.endDate < today ||
      startDate > endDate ||
      startDate.getTime() > latest ||
      endDate.getTime() > latest
    )
      throw new BadRequestException(
        'Selecciona un período desde hoy y dentro de los próximos 366 días; el término no puede ser anterior al inicio.',
      );
    const note = dto.note.trim();
    if (note.length < 3 || note.length > 280)
      throw new BadRequestException(
        'Describe el período con entre 3 y 280 caracteres para informar a las familias.',
      );
    return { startDate, endDate, note };
  }

  private async lock(tx: Prisma.TransactionClient, dojoId: string) {
    // Same order as one-day exceptions and capacity reviews: school, then classes.
    await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${dojoId} ORDER BY "id" FOR UPDATE`;
  }

  private async audit(
    tx: Prisma.TransactionClient,
    actorId: string,
    row: ClassVacation,
    action: string,
  ) {
    await tx.auditEvent.create({
      data: {
        dojoId: row.dojoId,
        actorId,
        entity: 'CLASS_VACATION',
        entityId: row.id,
        action,
        summary: `${toDay(row.startDate)} a ${toDay(row.endDate)}${row.cancelledFrom ? ` · Retirado desde ${toDay(row.cancelledFrom)}` : ''} · ${row.note}`,
      },
    });
  }

  async create(dojoId: string, actorId: string, dto: CreateClassVacationDto) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const data = this.validate(dto);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId);
      const row = await tx.classVacation.create({
        data: { dojoId, ...data, version: randomUUID() },
      });
      await this.audit(tx, actorId, row, 'VACATION_CREATED');
      await syncResourceCalendar(tx, dojoId);
      return serialize(row);
    });
  }

  private async current(
    tx: Prisma.TransactionClient,
    dojoId: string,
    id: string,
    expectedVersion: string,
  ) {
    const row = await tx.classVacation.findFirst({ where: { id, dojoId } });
    if (!row)
      throw new NotFoundException('El período no existe en esta escuela');
    if (row.version !== expectedVersion || row.cancelledFrom) throw conflict();
    if (toDay(row.endDate) < nowInChile().date)
      throw new BadRequestException(
        'Este período ya terminó y se conserva como historial',
      );
    return row;
  }

  async update(
    dojoId: string,
    actorId: string,
    id: string,
    dto: UpdateClassVacationDto,
  ) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId);
      const current = await this.current(tx, dojoId, id, dto.expectedVersion);
      const data = this.validate(dto, current);
      const changed = await tx.classVacation.updateMany({
        where: {
          id,
          dojoId,
          version: dto.expectedVersion,
          cancelledFrom: null,
        },
        data: { ...data, version: randomUUID() },
      });
      if (changed.count !== 1) throw conflict();
      const row = await tx.classVacation.findUniqueOrThrow({ where: { id } });
      await this.audit(tx, actorId, row, 'VACATION_UPDATED');
      await syncResourceCalendar(tx, dojoId);
      return serialize(row);
    });
  }

  async withdraw(
    dojoId: string,
    actorId: string,
    id: string,
    dto: WithdrawClassVacationDto,
  ) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId);
      await this.current(tx, dojoId, id, dto.expectedVersion);
      const changed = await tx.classVacation.updateMany({
        where: {
          id,
          dojoId,
          version: dto.expectedVersion,
          cancelledFrom: null,
        },
        data: {
          cancelledFrom: new Date(nowInChile().date),
          version: randomUUID(),
        },
      });
      if (changed.count !== 1) throw conflict();
      const row = await tx.classVacation.findUniqueOrThrow({ where: { id } });
      await this.audit(tx, actorId, row, 'VACATION_WITHDRAWN');
      await syncResourceCalendar(tx, dojoId);
      return serialize(row);
    });
  }
}
