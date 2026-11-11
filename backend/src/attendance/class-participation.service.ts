import {
  eligibleOn,
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { toString as qrSvg } from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertParticipation,
  guardianManaged,
  isMinor,
} from '../authorization/student-access';
import {
  calendarChanges,
  sessionOverride,
} from '../school-operations/class-calendar';
import { nowInChile } from '../schedule/schedule.util';
import {
  classDate,
  chileClassInstant,
  confirmationDeadline,
} from './class-participation.rules';
import {
  ConfirmClassDto,
  QrCheckinDto,
  SessionSelectionDto,
} from './dto/class-participation.dto';

type Db = Prisma.TransactionClient;
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
@Injectable()
export class ClassParticipationService
  implements OnModuleInit, OnModuleDestroy
{
  private cleanup?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.JEST_WORKER_ID) return;
    const purge = () =>
      void this.prisma.classQrSession
        .deleteMany({
          where: { expiresAt: { lt: new Date(Date.now() - 86400000) } },
        })
        .catch(() => undefined);
    purge();
    this.cleanup = setInterval(purge, 86400000);
    this.cleanup.unref();
  }
  onModuleDestroy() {
    if (this.cleanup) clearInterval(this.cleanup);
  }

  private async lock(tx: Db, dojoId: string) {
    await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR UPDATE`;
  }
  private async staff(db: Db, dojoId: string, actorId: string) {
    const member = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
    });
    if (member?.role !== 'PROFESSOR' && member?.role !== 'INSTRUCTOR')
      throw new ForbiddenException(
        'Solo el equipo docente de esta escuela puede revisar asistencia',
      );
  }
  private async access(
    db: Db,
    dojoId: string,
    studentId: string,
    actorId: string,
    mutate = false,
  ) {
    if (mutate) {
      await db.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId" IN (${studentId},${actorId}) ORDER BY "id" FOR UPDATE`;
      await db.$queryRaw`SELECT "id" FROM "GuardianLink" WHERE "dojoId"=${dojoId} AND "studentId"=${studentId} ORDER BY "id" FOR UPDATE`;
      await db.$queryRaw`SELECT "id" FROM "User" WHERE "id" IN (${studentId},${actorId}) ORDER BY "id" FOR SHARE`;
    }
    const student = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      include: { user: { select: { birthDate: true, accessMode: true } } },
    });
    if (student?.role !== 'STUDENT')
      throw new ForbiddenException('El alumno no pertenece a esta escuela');
    const member = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
    });
    let canAct = member?.role === 'PROFESSOR' || member?.role === 'INSTRUCTOR';
    if (!canAct && actorId === studentId)
      canAct = !guardianManaged(student.user);
    else if (!canAct) {
      const link = await db.guardianLink.findUnique({
        where: {
          guardianId_studentId_dojoId: {
            guardianId: actorId,
            studentId,
            dojoId,
          },
        },
        include: { guardian: { select: { birthDate: true } } },
      });
      if (!link || isMinor(link.guardian.birthDate))
        throw new ForbiddenException('No tienes acceso a este alumno');
      canAct = true;
    }
    if (mutate && !canAct)
      throw new ForbiddenException(
        'El apoderado adulto debe confirmar desde su cuenta',
      );
    return canAct;
  }
  private async session(
    db: Db,
    dojoId: string,
    selection: SessionSelectionDto,
  ) {
    const date = classDate(selection.date);
    const slot = await db.classSlot.findFirst({
      where: { id: selection.slotId, dojoId, archivedAt: null },
    });
    if (!slot || slot.weekday !== (date.getUTCDay() || 7))
      throw new NotFoundException('La clase no está programada para esa fecha');
    const current = sessionOverride(
      slot,
      selection.date,
      await calendarChanges(db, [dojoId], selection.date, selection.date),
    );
    if (!current) throw new ConflictException('La clase está suspendida');
    return {
      slot: current,
      date,
      startsAt: chileClassInstant(selection.date, current.startTime),
      closesAt: confirmationDeadline(selection.date, current.startTime),
    };
  }
  private async eligible(
    db: Db,
    dojoId: string,
    studentId: string,
    selection: SessionSelectionDto,
    slot: { rosterConfigured: boolean; studentIds: string[] },
  ) {
    if (!(await eligibleOn(db, dojoId, studentId, selection.date))) {
      throw new ConflictException(
        'El alumno está en pausa o tiene un retiro confirmado para esta fecha.',
      );
    }
    const absent = await db.absenceNotice.findFirst({
      where: {
        dojoId,
        studentId,
        date: classDate(selection.date),
        slotId: { in: ['', selection.slotId] },
        status: 'JUSTIFIED',
      },
    });
    if (absent)
      throw new ConflictException(
        'Hay una ausencia justificada para esta sesión',
      );
    if (!slot.rosterConfigured || slot.studentIds.includes(studentId)) return;
    const makeup = await db.absenceNotice.findFirst({
      where: {
        dojoId,
        studentId,
        makeupDate: classDate(selection.date),
        makeupSlotId: selection.slotId,
        status: 'JUSTIFIED',
        makeupStatus: 'CONFIRMED',
      },
    });
    if (!makeup)
      throw new ForbiddenException(
        'El alumno no está asignado ni tiene una recuperación confirmada en esta clase',
      );
  }
  async upcoming(dojoId: string, studentId: string, actorId: string) {
    const canAct = await this.access(this.prisma, dojoId, studentId, actorId);
    const today = nowInChile().date;
    const until = new Date(classDate(today).getTime() + 14 * 86400000);
    const [slots, changes, confirmations, notices] = await Promise.all([
      this.prisma.classSlot.findMany({
        where: { dojoId, archivedAt: null },
        orderBy: { startTime: 'asc' },
      }),
      calendarChanges(
        this.prisma,
        [dojoId],
        today,
        until.toISOString().slice(0, 10),
      ),
      this.prisma.classConfirmation.findMany({
        where: {
          dojoId,
          studentId,
          date: { gte: classDate(today), lte: until },
        },
      }),
      this.prisma.absenceNotice.findMany({
        where: {
          dojoId,
          studentId,
          status: 'JUSTIFIED',
          OR: [
            { date: { gte: classDate(today), lte: until } },
            {
              makeupStatus: 'CONFIRMED',
              makeupDate: { gte: classDate(today), lte: until },
            },
          ],
        },
      }),
    ]);
    const continuity = await loadContinuityEvents(this.prisma, dojoId, [
      studentId,
    ]);
    const otherActors = [
      ...new Set(
        confirmations
          .map((row) => row.actorId)
          .filter((id) => id && id !== studentId),
      ),
    ];
    const guardianActors = new Set(
      actorId === studentId && !canAct && otherActors.length
        ? (
            await this.prisma.guardianLink.findMany({
              where: { dojoId, studentId, guardianId: { in: otherActors } },
              select: { guardianId: true },
            })
          ).map((link) => link.guardianId)
        : [],
    );
    const sessions: Array<{
      slotId: string;
      date: string;
      name: string;
      startTime: string;
      closesAt: Date;
      open: boolean;
      absenceJustified: boolean;
      confirmation: {
        attending: boolean;
        version: number;
        stale: boolean;
        byGuardian: boolean;
      } | null;
    }> = [];
    for (let day = 0; day < 14; day++) {
      const date = new Date(classDate(today).getTime() + day * 86400000),
        key = date.toISOString().slice(0, 10);
      if (studentStateOn(continuity.get(studentId) ?? [], key) !== 'ACTIVE')
        continue;
      for (const slot of slots.filter(
        (s) => s.weekday === (date.getUTCDay() || 7),
      )) {
        if (
          slot.rosterConfigured &&
          !slot.studentIds.includes(studentId) &&
          !notices.some(
            (m) =>
              m.makeupStatus === 'CONFIRMED' &&
              m.makeupSlotId === slot.id &&
              m.makeupDate?.getTime() === date.getTime(),
          )
        )
          continue;
        const current = sessionOverride(slot, key, changes);
        if (!current) continue;
        let closesAt: Date;
        try {
          closesAt = confirmationDeadline(key, current.startTime);
        } catch {
          continue;
        }
        const confirmation = confirmations.find(
          (c) => c.slotId === slot.id && c.date.getTime() === date.getTime(),
        );
        const absenceJustified = notices.some(
          (notice) =>
            notice.date.getTime() === date.getTime() &&
            (notice.slotId === '' || notice.slotId === slot.id),
        );
        sessions.push({
          slotId: slot.id,
          date: key,
          name: slot.name,
          startTime: current.startTime,
          closesAt,
          open: canAct && !absenceJustified && Date.now() < closesAt.getTime(),
          absenceJustified,
          confirmation: confirmation
            ? {
                attending: confirmation.attending,
                version: confirmation.version,
                stale: confirmation.startTime !== current.startTime,
                byGuardian: guardianActors.has(confirmation.actorId),
              }
            : null,
        });
      }
    }
    sessions.sort((a, b) => a.closesAt.getTime() - b.closesAt.getTime());
    return { canAct, sessions };
  }
  async confirm(dojoId: string, actorId: string, input: ConfirmClassDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId);
      const session = await this.session(tx, dojoId, input);
      await this.access(tx, dojoId, input.studentId, actorId, true);
      await this.eligible(tx, dojoId, input.studentId, input, session.slot);
      await assertParticipation(tx, dojoId, [input.studentId]);
      if (Date.now() >= session.closesAt.getTime())
        throw new ConflictException(
          'La confirmación cierra 30 minutos antes del inicio de la clase',
        );
      if (
        session.date.getTime() >
        classDate(nowInChile().date).getTime() + 14 * 86400000
      )
        throw new BadRequestException(
          'Confirma una clase de los próximos 14 días',
        );
      const key = {
        dojoId,
        studentId: input.studentId,
        date: session.date,
        slotId: input.slotId,
      };
      const previous = await tx.classConfirmation.findUnique({
        where: { dojoId_studentId_date_slotId: key },
      });
      if ((previous?.version ?? null) !== (input.expectedVersion ?? null))
        throw new ConflictException(
          'La confirmación cambió en otra sesión. Actualiza antes de guardar',
        );
      return tx.classConfirmation.upsert({
        where: { dojoId_studentId_date_slotId: key },
        create: {
          ...key,
          actorId,
          attending: input.attending,
          startTime: session.slot.startTime,
        },
        update: {
          actorId,
          attending: input.attending,
          startTime: session.slot.startTime,
          version: { increment: 1 },
        },
        select: { attending: true, version: true, updatedAt: true },
      });
    });
  }
  async createQr(dojoId: string, actorId: string, input: SessionSelectionDto) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 2 * 60000);
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId);
      await this.staff(tx, dojoId, actorId);
      const session = await this.session(tx, dojoId, input);
      this.arrivalWindow(session.startsAt, session.slot.endTime, input.date);
      await tx.classQrSession.updateMany({
        where: {
          dojoId,
          date: session.date,
          slotId: input.slotId,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      await tx.classQrSession.create({
        data: {
          dojoId,
          slotId: input.slotId,
          date: session.date,
          startTime: session.slot.startTime,
          createdById: actorId,
          tokenHash: hash(token),
          expiresAt,
        },
      });
    });
    const origin = process.env.APP_PUBLIC_URL?.trim() || 'https://dojirapp.cl';
    const url = new URL('/avisos', origin);
    url.hash = new URLSearchParams({ checkin: token, dojo: dojoId }).toString();
    return {
      svg: await qrSvg(url.toString(), { type: 'svg', margin: 2 }),
      url: url.toString(),
      expiresAt,
    };
  }
  private arrivalWindow(
    startsAt: Date,
    endTime: string | null | undefined,
    date: string,
  ) {
    const end = endTime
      ? chileClassInstant(date, endTime)
      : new Date(startsAt.getTime() + 90 * 60000);
    if (
      Date.now() < startsAt.getTime() - 30 * 60000 ||
      Date.now() > end.getTime()
    )
      throw new ConflictException(
        'El registro QR está disponible desde 30 minutos antes y hasta el término de la clase',
      );
  }
  async checkin(actorId: string, input: QrCheckinDto) {
    const known = await this.prisma.classQrSession.findUnique({
      where: { tokenHash: hash(input.token) },
    });
    if (!known) throw new NotFoundException('El código QR no está disponible');
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, known.dojoId);
      const current = await tx.classQrSession.findUnique({
        where: { id: known.id },
      });
      if (
        !current ||
        current.revokedAt ||
        current.expiresAt.getTime() <= Date.now()
      )
        throw new ConflictException(
          'El código QR venció. Solicita el actual al profesor',
        );
      await this.staff(tx, current.dojoId, current.createdById);
      const inputSession = {
        date: current.date.toISOString().slice(0, 10),
        slotId: current.slotId,
      };
      const session = await this.session(tx, current.dojoId, inputSession);
      if (session.slot.startTime !== current.startTime)
        throw new ConflictException('La clase cambió. Solicita un QR nuevo');
      this.arrivalWindow(
        session.startsAt,
        session.slot.endTime,
        inputSession.date,
      );
      await this.access(tx, current.dojoId, input.studentId, actorId, true);
      await this.eligible(
        tx,
        current.dojoId,
        input.studentId,
        inputSession,
        session.slot,
      );
      await assertParticipation(tx, current.dojoId, [input.studentId]);
      const key = {
        dojoId: current.dojoId,
        studentId: input.studentId,
        date: current.date,
        slotId: current.slotId,
      };
      await tx.classCheckin.upsert({
        where: { dojoId_studentId_date_slotId: key },
        create: { ...key, actorId, startTime: current.startTime },
        update: { actorId, startTime: current.startTime },
        select: { id: true },
      });
      return {
        received: true,
        message: 'Registro recibido. El docente confirmará la asistencia real.',
      };
    });
  }
  async staffSession(
    dojoId: string,
    actorId: string,
    selection: SessionSelectionDto,
  ) {
    await this.staff(this.prisma, dojoId, actorId);
    const session = await this.session(this.prisma, dojoId, selection);
    const where = {
      dojoId,
      date: session.date,
      slotId: selection.slotId,
      student: {
        dojoMemberships: { some: { dojoId, role: 'STUDENT' as const } },
      },
    };
    const [confirmations, checkins] = await Promise.all([
      this.prisma.classConfirmation.findMany({
        where,
        select: {
          studentId: true,
          attending: true,
          startTime: true,
          student: { select: { name: true } },
        },
      }),
      this.prisma.classCheckin.findMany({
        where,
        select: {
          studentId: true,
          createdAt: true,
          startTime: true,
          student: { select: { name: true } },
        },
      }),
    ]);
    return {
      closesAt: session.closesAt,
      confirmations: confirmations.map((c) => ({
        studentId: c.studentId,
        name: c.student.name,
        attending: c.attending,
        stale: c.startTime !== session.slot.startTime,
      })),
      checkins: checkins
        .filter((c) => c.startTime === session.slot.startTime)
        .map((c) => ({
          studentId: c.studentId,
          name: c.student.name,
          createdAt: c.createdAt,
        })),
    };
  }
}
