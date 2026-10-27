import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { StudentContinuityEvent } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { assertReportAccess } from '../school-functions/function-access';
import { nowInChile } from '../schedule/schedule.util';
import {
  continuityAudit,
  schoolLock,
  staffAccess,
  validDay,
} from '../school-management/continuity-access';
import { StudentContinuityDto, WithdrawPauseDto } from './school-records.dto';
import { studentStateOn } from './continuity.rules';

const DAY = 86400000;
const day = (date: Date) => date.toISOString().slice(0, 10);
const conflict = () =>
  new ConflictException(
    'La continuidad del alumno cambió. Actualiza antes de guardar.',
  );
function eventView(event: StudentContinuityEvent) {
  return {
    id: event.id,
    kind: event.kind,
    sequence: event.sequence,
    startDate: day(event.startDate),
    endDate: event.endDate ? day(event.endDate) : null,
    reason: event.reason,
    cancelledFrom: event.cancelledFrom ? day(event.cancelledFrom) : null,
    createdAt: event.createdAt.toISOString(),
  };
}

@Injectable()
export class StudentContinuityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async view(dojoId: string, actorId: string, studentId: string) {
    await assertReportAccess(this.prisma, dojoId, actorId);
    const [member, record] = await Promise.all([
      this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { dojoId, userId: studentId } },
        select: { role: true },
      }),
      this.prisma.studentContinuityRecord.findUnique({
        where: { dojoId_studentId: { dojoId, studentId } },
        include: { events: { orderBy: { sequence: 'asc' } } },
      }),
    ]);
    if (member?.role !== 'STUDENT' && !record)
      throw new NotFoundException(
        'No hay antecedentes de este alumno en la escuela.',
      );
    await assertReportAccess(this.prisma, dojoId, actorId);
    const access = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
      select: { role: true },
    });
    const teaching =
      !!access && ['PROFESSOR', 'INSTRUCTOR'].includes(access.role);
    return {
      canManage: access?.role === 'PROFESSOR',
      studentId,
      version: record?.version ?? null,
      today: nowInChile().date,
      state: studentStateOn(record?.events ?? [], nowInChile().date),
      events: (record?.events ?? []).map((event) => ({
        ...eventView(event),
        reason: teaching ? event.reason : null,
      })),
      financialPolicy:
        'No modifica cuotas ni pagos. Los ajustes de cobros se realizan por separado en Finanzas.',
    };
  }

  private validate(body: StudentContinuityDto) {
    const today = nowInChile().date;
    const startDate = validDay(body.startDate),
      endDate = body.endDate ? validDay(body.endDate) : null;
    const reason = body.reason.trim();
    if (reason.length < 3 || reason.length > 500)
      throw new BadRequestException(
        'Escribe un motivo administrativo de entre 3 y 500 caracteres.',
      );
    if (body.kind === 'PAUSE') {
      if (
        !endDate ||
        body.startDate < today ||
        endDate < startDate ||
        endDate.getTime() > new Date(today).getTime() + 366 * DAY
      ) {
        throw new BadRequestException(
          'La pausa debe comenzar hoy o después, terminar el mismo día o después y estar dentro de los próximos 366 días.',
        );
      }
    } else if (body.endDate || body.startDate > today) {
      throw new BadRequestException(
        'El retiro y la reincorporación se confirman con fecha de hoy o anterior y sin fecha de término.',
      );
    }
    return { startDate, endDate, reason };
  }

  async append(
    dojoId: string,
    actorId: string,
    studentId: string,
    body: StudentContinuityDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const data = {
      startDate: validDay(body.startDate),
      endDate: body.endDate ? validDay(body.endDate) : null,
      reason: body.reason.trim(),
    };
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          dojoId,
          actorId,
          studentId,
          kind: body.kind,
          ...data,
        }),
      )
      .digest('hex');
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId, true);
      const member = await tx.dojoMembership.findUnique({
        where: { userId_dojoId: { dojoId, userId: studentId } },
      });
      if (member?.role !== 'STUDENT')
        throw new NotFoundException(
          'El alumno no está matriculado en esta escuela.',
        );
      const current = await tx.studentContinuityRecord.findUnique({
        where: { dojoId_studentId: { dojoId, studentId } },
        include: { events: { orderBy: { sequence: 'asc' } } },
      });
      const repeated = await tx.studentContinuityEvent.findUnique({
        where: { requestId: body.requestId },
      });
      if (repeated) {
        if (repeated.recordId !== current?.id || repeated.payloadHash !== hash)
          throw new ConflictException(
            'El identificador de la operación ya se utilizó para otro registro.',
          );
        return this.result(studentId, current.version, current.events);
      }
      this.validate(body);
      if ((current?.version ?? null) !== (body.expectedVersion ?? null))
        throw conflict();
      const events = current?.events ?? [];
      const state = studentStateOn(events, body.startDate);
      if (body.kind === 'PAUSE') {
        if (state === 'WITHDRAWN')
          throw new BadRequestException(
            'Confirma la reincorporación antes de programar una pausa.',
          );
        if (
          events.some(
            (event) =>
              event.kind === 'PAUSE' &&
              event.endDate &&
              (!event.cancelledFrom ||
                day(event.cancelledFrom) > body.startDate) &&
              day(event.startDate) <= body.endDate! &&
              day(event.endDate) >= body.startDate,
          )
        ) {
          throw new ConflictException(
            'El período coincide con otra pausa. Retira o termina la pausa vigente antes de registrar otra.',
          );
        }
      } else {
        const firstAttendance = await tx.attendance.findFirst({
          where: { dojoId, userId: studentId },
          orderBy: { date: 'asc' },
          select: { date: true },
        });
        const joinedOn = [
          nowInChile(member.createdAt).date,
          ...(firstAttendance ? [day(firstAttendance.date)] : []),
        ].sort()[0];
        if (body.startDate < joinedOn)
          throw new BadRequestException(
            'La fecha es anterior al ingreso o al primer registro documentado del alumno.',
          );
        const lastTransition = events
          .filter((event) => event.kind !== 'PAUSE')
          .at(-1);
        if (lastTransition && day(lastTransition.startDate) > body.startDate)
          throw new BadRequestException(
            'La fecha no puede ser anterior al último cambio confirmado.',
          );
        if (body.kind === 'WITHDRAWAL' && state === 'WITHDRAWN')
          throw new ConflictException(
            'Este alumno ya tiene un retiro confirmado.',
          );
        if (body.kind === 'RETURN' && state === 'ACTIVE')
          throw new BadRequestException(
            'El alumno ya está activo en esa fecha.',
          );
      }
      const version = randomUUID();
      const record = current
        ? await tx.studentContinuityRecord.update({
            where: { id: current.id },
            data: { version },
          })
        : await tx.studentContinuityRecord.create({
            data: { dojoId, studentId, version },
          });
      if (body.kind === 'RETURN' && current) {
        await tx.studentContinuityEvent.updateMany({
          where: {
            recordId: current.id,
            kind: 'PAUSE',
            startDate: { lte: data.startDate },
            endDate: { gte: data.startDate },
            OR: [
              { cancelledFrom: null },
              { cancelledFrom: { gt: data.startDate } },
            ],
          },
          data: { cancelledFrom: data.startDate },
        });
      }
      const event = await tx.studentContinuityEvent.create({
        data: {
          recordId: record.id,
          kind: body.kind,
          sequence: (events.at(-1)?.sequence ?? 0) + 1,
          ...data,
          requestId: body.requestId,
          payloadHash: hash,
          createdById: actorId,
        },
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'StudentContinuity',
        event.id,
        'STUDENT_CONTINUITY_CHANGED',
        body.kind + ' · ' + body.startDate,
      );
      const updated = await tx.studentContinuityEvent.findMany({
        where: { recordId: record.id },
        orderBy: { sequence: 'asc' },
      });
      return this.result(studentId, version, updated);
    });
  }

  private result(
    studentId: string,
    version: string,
    events: StudentContinuityEvent[],
  ) {
    return {
      studentId,
      version,
      today: nowInChile().date,
      state: studentStateOn(events, nowInChile().date),
      events: events.map(eventView),
    };
  }

  async withdrawPause(
    dojoId: string,
    actorId: string,
    studentId: string,
    eventId: string,
    body: WithdrawPauseDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId, true);
      const record = await tx.studentContinuityRecord.findUnique({
        where: { dojoId_studentId: { dojoId, studentId } },
        include: { events: { orderBy: { sequence: 'asc' } } },
      });
      if (!record) throw new NotFoundException('No hay pausas registradas.');
      if (record.version !== body.expectedVersion) throw conflict();
      const event = record.events.find(
        (row) => row.id === eventId && row.kind === 'PAUSE',
      );
      if (!event || !event.endDate || day(event.endDate) < nowInChile().date)
        throw new NotFoundException(
          'No hay una pausa vigente o futura para retirar.',
        );
      if (event.cancelledFrom) throw conflict();
      await tx.studentContinuityEvent.update({
        where: { id: event.id },
        data: { cancelledFrom: new Date(nowInChile().date) },
      });
      const version = randomUUID();
      await tx.studentContinuityRecord.update({
        where: { id: record.id },
        data: { version },
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'StudentContinuity',
        event.id,
        'STUDENT_PAUSE_WITHDRAWN',
        'Pausa retirada desde hoy; historial conservado',
      );
      const updated = await tx.studentContinuityEvent.findMany({
        where: { recordId: record.id },
        orderBy: { sequence: 'asc' },
      });
      return this.result(studentId, version, updated);
    });
  }
}
