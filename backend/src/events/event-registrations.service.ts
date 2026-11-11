import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { DojoEvent, Prisma } from '@prisma/client';
import {
  assertParticipation,
  guardianManaged,
  isMinor,
  participationState,
} from '../authorization/student-access';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  continuityAudit,
  schoolLock,
  staffAccess,
  studentAccess,
} from '../school-management/continuity-access';
import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';
import type { EventRegistrationSettingsDto } from './event-registrations.dto';

function eventDay(event: DojoEvent) {
  return event.date.toISOString().slice(0, 10);
}

function started(event: DojoEvent) {
  const now = nowInChile();
  return (
    eventDay(event) < now.date ||
    (eventDay(event) === now.date && !!event.time && event.time <= now.time)
  );
}

function canRegister(event: DojoEvent) {
  return (
    event.registrationCapacity !== null &&
    !event.registrationClosedAt &&
    !started(event)
  );
}

@Injectable()
export class EventRegistrationsService {
  constructor(private readonly prisma: PrismaService) {}

  async publicView(eventId: string) {
    const event = await this.prisma.dojoEvent.findFirst({
      where: { id: eventId, registrationCapacity: { not: null } },
      include: { dojo: { select: { name: true } } },
    });
    if (!event)
      throw new NotFoundException(
        'El evento no está disponible para inscripción.',
      );
    const confirmed = await this.prisma.eventRegistration.count({
      where: { eventId, status: 'CONFIRMED' },
    });
    return {
      title: event.title,
      body: event.body,
      date: eventDay(event),
      time: event.time,
      place: event.place,
      school: event.dojo.name,
      open: canRegister(event),
      canCancel: !started(event),
      available: Math.max(0, (event.registrationCapacity ?? 0) - confirmed),
    };
  }

  async targets(eventId: string, actorId: string) {
    const event = await this.prisma.dojoEvent.findFirst({
      where: { id: eventId, registrationCapacity: { not: null } },
    });
    if (!event)
      throw new NotFoundException(
        'El evento no está disponible para inscripción.',
      );
    const actor = await this.prisma.user.findUniqueOrThrow({
      where: { id: actorId },
      select: { birthDate: true, accessMode: true },
    });
    const links = isMinor(actor.birthDate)
      ? []
      : await this.prisma.guardianLink.findMany({
          where: { dojoId: event.dojoId, guardianId: actorId },
          select: { studentId: true },
        });
    const candidates = links.map((link) => link.studentId);
    if (!guardianManaged(actor)) candidates.push(actorId);
    const [members, registrations] = await Promise.all([
      this.prisma.dojoMembership.findMany({
        where: {
          dojoId: event.dojoId,
          role: 'STUDENT',
          userId: { in: candidates },
        },
        select: { userId: true, user: { select: { name: true } } },
        orderBy: { user: { name: 'asc' } },
      }),
      this.prisma.eventRegistration.findMany({
        where: {
          eventId,
          studentId: { in: candidates },
          status: { not: 'CANCELLED' },
        },
        select: { studentId: true, status: true },
      }),
    ]);
    return members.map((member) => ({
      studentId: member.userId,
      name: member.user.name,
      status:
        registrations.find((row) => row.studentId === member.userId)?.status ??
        null,
    }));
  }

  private async load(
    tx: Prisma.TransactionClient,
    dojoId: string,
    eventId: string,
  ) {
    const event = await tx.dojoEvent.findFirst({
      where: { id: eventId, dojoId },
    });
    if (!event) throw new NotFoundException('El evento no existe.');
    return event;
  }

  async staffView(dojoId: string, eventId: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actor);
      const event = await this.load(tx, dojoId, eventId);
      const registrations = await tx.eventRegistration.findMany({
        where: { eventId, status: { not: 'CANCELLED' } },
        orderBy: [{ queuedAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          status: true,
          attendedAt: true,
          student: { select: { name: true } },
        },
      });
      return {
        title: event.title,
        capacity: event.registrationCapacity,
        open: canRegister(event),
        accepting: event.registrationClosedAt === null,
        canRecord: eventDay(event) <= nowInChile().date && !canRegister(event),
        registrations,
      };
    });
  }

  async configure(
    dojoId: string,
    eventId: string,
    actor: string,
    dto: EventRegistrationSettingsDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor);
      const event = await this.load(tx, dojoId, eventId);
      if (dto.open && started(event))
        throw new ConflictException('El evento ya comenzó o terminó.');
      const confirmed = await tx.eventRegistration.count({
        where: { eventId, status: 'CONFIRMED' },
      });
      if (dto.capacity < confirmed)
        throw new ConflictException(
          'El cupo no puede ser menor que las inscripciones confirmadas.',
        );
      const updated = await tx.dojoEvent.update({
        where: { id: eventId },
        data: {
          registrationCapacity: dto.capacity,
          registrationClosedAt: dto.open
            ? null
            : (event.registrationClosedAt ?? new Date()),
        },
      });
      if (dto.open) await this.promote(tx, updated, dto.capacity - confirmed);
      await continuityAudit(
        tx,
        dojoId,
        actor,
        'event',
        eventId,
        'REGISTRATION_SETTINGS',
        `Cupo: ${dto.capacity} · ${dto.open ? 'Abierta' : 'Cerrada'}`,
      );
      return { ok: true };
    });
  }

  async setRegistration(
    eventId: string,
    actor: string,
    studentId: string,
    join: boolean,
  ) {
    const existing = await this.prisma.dojoEvent.findFirst({
      where: { id: eventId, registrationCapacity: { not: null } },
      select: { dojoId: true },
    });
    if (!existing)
      throw new NotFoundException(
        'El evento no está disponible para inscripción.',
      );
    return this.prisma.$transaction(async (tx) => {
      const { dojoId } = existing;
      await schoolLock(tx, dojoId);
      await studentAccess(tx, dojoId, studentId, actor, true);
      const event = await this.load(tx, dojoId, eventId);
      const where = { eventId_studentId: { eventId, studentId } };
      const current = await tx.eventRegistration.findUnique({ where });
      if (join && current && current.status !== 'CANCELLED')
        return { status: current.status };
      if (!join && (!current || current.status === 'CANCELLED'))
        return { status: null };
      if (
        started(event) ||
        (!join && current?.attendedAt) ||
        (join && !canRegister(event))
      )
        throw new ConflictException('Ya no puedes cambiar esta inscripción.');
      if (join) {
        await assertParticipation(tx, dojoId, [studentId]);
        const continuity = await loadContinuityEvents(tx, dojoId, [studentId]);
        if (
          studentStateOn(continuity.get(studentId) ?? [], eventDay(event)) !==
          'ACTIVE'
        )
          throw new ConflictException(
            'El alumno está en pausa o retirado para esa fecha.',
          );
        const row = await tx.eventRegistration.upsert({
          where,
          create: { eventId, studentId, status: 'WAITLISTED' },
          update: {
            status: 'WAITLISTED',
            queuedAt: new Date(),
            attendedAt: null,
          },
        });
        const confirmed = await tx.eventRegistration.count({
          where: { eventId, status: 'CONFIRMED' },
        });
        await this.promote(
          tx,
          event,
          (event.registrationCapacity ?? 0) - confirmed,
        );
        const updated = await tx.eventRegistration.findUniqueOrThrow({
          where: { id: row.id },
        });
        return { status: updated.status };
      }
      await tx.eventRegistration.update({
        where,
        data: { status: 'CANCELLED' },
      });
      if (current?.status === 'CONFIRMED' && canRegister(event))
        await this.promote(tx, event, 1);
      return { status: null };
    });
  }

  private async promote(
    tx: Prisma.TransactionClient,
    event: DojoEvent,
    slots: number,
  ) {
    if (slots <= 0) return;
    const waiting = await tx.eventRegistration.findMany({
      where: { eventId: event.id, status: 'WAITLISTED' },
      orderBy: [{ queuedAt: 'asc' }, { id: 'asc' }],
      select: { id: true, studentId: true },
    });
    if (!waiting.length) return;
    const continuity = await loadContinuityEvents(
      tx,
      event.dojoId,
      waiting.map((row) => row.studentId),
    );
    for (const row of waiting) {
      if (!slots) break;
      const member = await tx.dojoMembership.findUnique({
        where: {
          userId_dojoId: { userId: row.studentId, dojoId: event.dojoId },
        },
        select: { role: true },
      });
      if (
        member?.role !== 'STUDENT' ||
        studentStateOn(continuity.get(row.studentId) ?? [], eventDay(event)) !==
          'ACTIVE' ||
        (await participationState(tx, event.dojoId, row.studentId)) !== 'ACTIVE'
      )
        continue;
      await tx.eventRegistration.update({
        where: { id: row.id },
        data: { status: 'CONFIRMED' },
      });
      slots--;
    }
  }

  async recordAttendance(
    dojoId: string,
    eventId: string,
    actor: string,
    registrationIds: string[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor);
      const event = await this.load(tx, dojoId, eventId);
      if (eventDay(event) > nowInChile().date || canRegister(event))
        throw new ConflictException(
          'Cierra las inscripciones y registra asistencia el día del evento o después.',
        );
      const rows = await tx.eventRegistration.findMany({
        where: { eventId, id: { in: registrationIds }, status: 'CONFIRMED' },
        select: { id: true, studentId: true, attendedAt: true },
      });
      if (rows.length !== registrationIds.length)
        throw new ConflictException(
          'La lista cambió. Actualiza las inscripciones.',
        );
      const pending = rows.filter((row) => !row.attendedAt);
      for (const row of pending) {
        await tx.budoRecord.upsert({
          where: { eventId_userId: { eventId, userId: row.studentId } },
          create: {
            eventId,
            userId: row.studentId,
            dojoId,
            title: event.title,
            kind: 'OTHER',
            date: event.date,
            place: event.place,
            createdById: actor,
          },
          update: {},
        });
      }
      if (pending.length) {
        await tx.eventRegistration.updateMany({
          where: { id: { in: pending.map((row) => row.id) } },
          data: { attendedAt: new Date() },
        });
        await continuityAudit(
          tx,
          dojoId,
          actor,
          'event',
          eventId,
          'RECORDED_ATTENDANCE',
          `${pending.length} asistentes registrados en la libreta`,
        );
      }
      return { recorded: pending.length };
    });
  }
}
