import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { nowInChile, startOfChileDay } from '../schedule/schedule.util';
import {
  schoolLock,
  validDay,
  continuityAudit,
} from '../school-management/continuity-access';
import {
  activeFunctionWhere,
  assertFunctionAccount,
  assertFunctionAccess,
  assertReportAccess,
  assertTeachingAccess,
  assertCalendarAccess,
  FUNCTION_AGREEMENT_VERSION,
} from './function-access';
import { TournamentsService } from '../tournaments/tournaments.service';
import {
  SaveFunctionDto,
  FunctionVersionDto,
  QuickRecordDto,
  JudgeResultDto,
} from './school-functions.dto';
import { eligibleOn } from '../school-records/continuity.rules';
import {
  calendarChanges,
  isSessionSuspended,
} from '../school-operations/class-calendar';

@Injectable()
export class SchoolFunctionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly tournaments: TournamentsService,
  ) {}
  async mine(actorId: string) {
    const [user, memberships, grants, academicAssignments] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: actorId },
        select: {
          processorAgreementAcceptedAt: true,
          processorAgreementVersion: true,
        },
      }),
      this.prisma.dojoMembership.findMany({
        where: { userId: actorId, role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
        select: { dojo: { select: { id: true, name: true } }, role: true },
      }),
      this.prisma.schoolFunctionGrant.findMany({
        where: activeFunctionWhere(actorId),
        include: {
          dojo: { select: { id: true, name: true } },
          tournament: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.scopedAccessGrant.count({
        where: {
          userId: actorId,
          revokedAt: null,
          approvalStatus: 'APPROVED',
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      }),
    ]);
    return {
      academicAssignments,
      requiresAgreement:
        !user.processorAgreementAcceptedAt ||
        user.processorAgreementVersion !== FUNCTION_AGREEMENT_VERSION,
      assignments: [
        ...memberships.map((row) => ({
          dojo: row.dojo,
          kind: row.role === 'PROFESSOR' ? 'OWNER' : 'TEACHING',
          tournament: null,
          tatami: null,
          endDate: null,
        })),
        ...grants.map((row) => ({
          id: row.id,
          dojo: row.dojo,
          kind: row.kind,
          tournament: row.tournament,
          tatami: row.tatami,
          endDate: row.endDate?.toISOString().slice(0, 10) ?? null,
        })),
      ],
    };
  }
  private async manager(
    db: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
  ) {
    const membership = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
      select: { role: true },
    });
    if (membership?.role === 'PROFESSOR') return true;
    await assertFunctionAccess(db, dojoId, actorId, ['COORDINATOR']);
    return false;
  }
  async list(dojoId: string, actorId: string) {
    const owner = await this.manager(this.prisma, dojoId, actorId);
    const grants = await this.prisma.schoolFunctionGrant.findMany({
      where: { dojoId },
      include: {
        user: { select: { id: true, name: true, email: true } },
        tournament: { select: { id: true, title: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    await this.manager(this.prisma, dojoId, actorId);
    return {
      owner,
      grants: grants.map((row) => ({
        id: row.id,
        user: row.user,
        kind: row.kind,
        tournament: row.tournament,
        tatami: row.tatami,
        startDate: row.startDate.toISOString().slice(0, 10),
        endDate: row.endDate?.toISOString().slice(0, 10) ?? null,
        revokedAt: row.revokedAt,
        version: row.version,
      })),
    };
  }
  async calendar(dojoId: string, actorId: string) {
    await assertCalendarAccess(this.prisma, dojoId, actorId);
    const today = nowInChile().date,
      until = new Date(Date.parse(today) + 366 * 86400000)
        .toISOString()
        .slice(0, 10);
    const [slots, changes, team, dojo] = await Promise.all([
      this.prisma.classSlot.findMany({
        where: { dojoId, archivedAt: null },
        select: {
          id: true,
          name: true,
          weekday: true,
          startTime: true,
          endTime: true,
        },
        orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
      }),
      calendarChanges(this.prisma, [dojoId], today, until),
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
        select: { role: true, user: { select: { id: true, name: true } } },
      }),
      this.prisma.dojo.findUniqueOrThrow({
        where: { id: dojoId },
        select: { name: true },
      }),
    ]);
    await assertCalendarAccess(this.prisma, dojoId, actorId);
    return {
      dojoName: dojo.name,
      slots,
      changes: changes.map((row) => ({
        id: row.id,
        date: row.date.toISOString().slice(0, 10),
        slotId: row.slotId,
        status: row.status,
        note: row.note,
        startTime: row.startTime,
        endTime: row.endTime,
        replacementName: row.replacementName,
        vacationId: row.vacationId ?? null,
      })),
      team: team.map((row) => ({ ...row.user, role: row.role })),
    };
  }
  async save(dojoId: string, actorId: string, body: SaveFunctionDto) {
    const today = nowInChile().date,
      startDate = validDay(body.startDate),
      endDate = body.endDate ? validDay(body.endDate) : null;
    if (
      body.startDate < today ||
      (endDate && endDate < startDate) ||
      startDate.getTime() > Date.parse(today) + 366 * 86400000
    )
      throw new BadRequestException(
        'Revisa las fechas de vigencia de la función.',
      );
    if (
      body.kind === 'TOURNAMENT_JUDGE' &&
      (!body.tournamentId ||
        !endDate ||
        endDate.getTime() > Date.parse(today) + 366 * 86400000)
    )
      throw new BadRequestException(
        'La función de juez requiere un torneo y una fecha de término dentro de un año.',
      );
    if (body.kind !== 'TOURNAMENT_JUDGE' && (body.tournamentId || body.tatami))
      throw new BadRequestException(
        'Solo los jueces se asignan a un torneo o tatami.',
      );
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      const owner = await this.manager(tx, dojoId, actorId);
      if (!owner)
        throw new ForbiddenException(
          'La asignación de funciones corresponde al responsable de la escuela.',
        );
      const target = await tx.user.findUnique({
        where: { email: body.email.trim().toLowerCase() },
        select: { id: true },
      });
      if (!target)
        throw new NotFoundException(
          'La persona debe crear y verificar su cuenta de Dojirapp antes de recibir una función.',
        );
      await assertFunctionAccount(tx, target.id, false);
      if (
        body.tournamentId &&
        !(await tx.tournament.findFirst({
          where: { id: body.tournamentId, dojoId, hosted: true },
          select: { id: true },
        }))
      )
        throw new BadRequestException(
          'Selecciona un torneo organizado por esta escuela.',
        );
      const scopeKey =
        body.kind === 'TOURNAMENT_JUDGE' ? body.tournamentId! : '';
      const where = {
        dojoId_userId_kind_scopeKey: {
          dojoId,
          userId: target.id,
          kind: body.kind,
          scopeKey,
        },
      };
      const previous = await tx.schoolFunctionGrant.findUnique({ where });
      if ((previous?.version ?? null) !== (body.expectedVersion ?? null))
        throw new ConflictException(
          'La función cambió. Actualiza la lista antes de guardar.',
        );
      const data = {
        startDate,
        endDate,
        tournamentId: body.tournamentId ?? null,
        tatami: body.tatami?.trim() || null,
        revokedAt: null,
        version: randomUUID(),
      };
      const saved = previous
        ? await tx.schoolFunctionGrant.update({
            where: { id: previous.id },
            data,
          })
        : await tx.schoolFunctionGrant.create({
            data: {
              dojoId,
              userId: target.id,
              kind: body.kind,
              scopeKey,
              createdById: actorId,
              ...data,
            },
          });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'SchoolFunctionGrant',
        saved.id,
        'FUNCTION_ASSIGNED',
        body.kind +
          ' · Vigencia ' +
          body.startDate +
          (body.endDate ? ' a ' + body.endDate : ''),
      );
      return { id: saved.id, version: saved.version };
    });
  }
  async revoke(
    dojoId: string,
    actorId: string,
    id: string,
    body: FunctionVersionDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      const owner = await this.manager(tx, dojoId, actorId);
      const row = await tx.schoolFunctionGrant.findFirst({
        where: { id, dojoId },
      });
      if (!row)
        throw new NotFoundException('La función no pertenece a esta escuela.');
      if (!owner)
        throw new ForbiddenException(
          'Solo el responsable puede retirar esta función.',
        );
      if (row.version !== body.expectedVersion || row.revokedAt)
        throw new ConflictException(
          'La función cambió. Actualiza antes de retirarla.',
        );
      await tx.schoolFunctionGrant.update({
        where: { id },
        data: { revokedAt: new Date(), version: randomUUID() },
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'SchoolFunctionGrant',
        id,
        'FUNCTION_REVOKED',
        'Se retiró la función ' + row.kind,
      );
      return { ok: true };
    });
  }
  async audit(dojoId: string, actorId: string, from: string, until: string) {
    await assertReportAccess(this.prisma, dojoId, actorId);
    const start = validDay(from),
      end = validDay(until);
    if (end < start || end.getTime() - start.getTime() > 366 * 86400000)
      throw new BadRequestException('Selecciona un rango de hasta 366 días.');
    const activityStart = startOfChileDay(start);
    const activityEnd = startOfChileDay(new Date(end.getTime() + 86400000));
    const [movements, activity, dojo] = await Promise.all([
      this.prisma.ledgerEntry.findMany({
        where: { dojoId, occurredOn: { gte: start, lte: end } },
        select: {
          id: true,
          title: true,
          kind: true,
          category: true,
          status: true,
          amountCents: true,
          occurredOn: true,
          paidOn: true,
        },
        orderBy: [{ occurredOn: 'desc' }, { id: 'asc' }],
        take: 2001,
      }),
      this.prisma.auditEvent.findMany({
        where: {
          dojoId,
          entity: {
            in: [
              'SchoolFunctionGrant',
              'StudentContinuity',
              'CLASS_EXCEPTION',
              'CLASS_VACATION',
              'RecordImportBatch',
              'ledger_entry',
              'ledger',
              'family_payment',
            ],
          },
          createdAt: { gte: activityStart, lt: activityEnd },
        },
        select: {
          id: true,
          entity: true,
          action: true,
          summary: true,
          createdAt: true,
          actor: {
            select: {
              id: true,
              name: true,
              dojoMemberships: {
                where: { dojoId, role: { in: ['PROFESSOR', 'INSTRUCTOR'] } },
                select: { id: true },
                take: 1,
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 1001,
      }),
      this.prisma.dojo.findUniqueOrThrow({
        where: { id: dojoId },
        select: { name: true },
      }),
    ]);
    await assertReportAccess(this.prisma, dojoId, actorId);
    return {
      dojoName: dojo.name,
      from,
      until,
      movements: movements.slice(0, 2000),
      activity: activity.slice(0, 1000).map(({ actor, ...row }) => ({
        ...row,
        actorName:
          actor && (actor.id === actorId || actor.dojoMemberships.length)
            ? actor.name
            : null,
      })),
      truncated: movements.length > 2000 || activity.length > 1000,
    };
  }
  async classes(dojoId: string, actorId: string) {
    await assertTeachingAccess(this.prisma, dojoId, actorId);
    const [slots, students] = await Promise.all([
      this.prisma.classSlot.findMany({
        where: { dojoId, archivedAt: null },
        select: {
          id: true,
          name: true,
          weekday: true,
          startTime: true,
          endTime: true,
        },
        orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
      }),
      this.prisma.dojoMembership.findMany({
        where: { dojoId, role: 'STUDENT' },
        select: { user: { select: { id: true, name: true } } },
        orderBy: { user: { name: 'asc' } },
      }),
    ]);
    return { slots, students: students.map((row) => row.user) };
  }
  async note(dojoId: string, actorId: string, body: QuickRecordDto) {
    await assertTeachingAccess(this.prisma, dojoId, actorId);
    const date = validDay(body.date),
      today = nowInChile().date;
    if (
      body.date > today ||
      date.getTime() < Date.parse(today) - 366 * 86400000 ||
      body.note.trim().length < 3
    )
      throw new BadRequestException(
        'Selecciona una fecha del último año y escribe al menos tres caracteres.',
      );
    const hash = createHash('sha256')
      .update(
        JSON.stringify({ ...body, note: body.note.trim(), dojoId, actorId }),
      )
      .digest('hex');
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await assertTeachingAccess(tx, dojoId, actorId);
      const old = await tx.schoolQuickRecord.findUnique({
        where: { id: body.requestId },
      });
      if (old) {
        if (old.payloadHash !== hash)
          throw new ConflictException('El envío corresponde a otro registro.');
        return { id: old.id };
      }
      if (
        !(await tx.dojoMembership.findFirst({
          where: { dojoId, userId: body.studentId, role: 'STUDENT' },
          select: { id: true },
        }))
      )
        throw new BadRequestException('El alumno no pertenece a esta escuela.');
      if (
        body.slotId &&
        !(await tx.classSlot.findFirst({
          where: {
            id: body.slotId,
            dojoId,
            archivedAt: null,
            weekday: date.getUTCDay() || 7,
          },
          select: { id: true },
        }))
      )
        throw new BadRequestException('La clase no corresponde a esa fecha.');
      if (body.kind === 'JUSTIFICATION') {
        if (
          !(await eligibleOn(tx, dojoId, body.studentId, body.date)) ||
          (await isSessionSuspended(tx, dojoId, date, body.slotId ?? ''))
        )
          throw new BadRequestException(
            'La fecha está suspendida o el alumno tiene una pausa o retiro vigente.',
          );
        const key = {
          dojoId,
          studentId: body.studentId,
          date,
          slotId: body.slotId ?? '',
        };
        const existing = await tx.absenceNotice.findUnique({
          where: { dojoId_studentId_date_slotId: key },
        });
        if (existing && existing.status !== 'CANCELLED')
          throw new ConflictException(
            'Ya existe un aviso para esa fecha. Revísalo en Avisos y recuperaciones.',
          );
        const data = {
          reason: body.note.trim(),
          status: 'JUSTIFIED' as const,
          reviewedById: actorId,
          reviewNote: 'Registrada por el equipo docente',
        };
        if (
          existing &&
          (existing.makeupStatus === 'CONFIRMED' ||
            existing.makeupStatus === 'WAITLISTED')
        )
          throw new ConflictException(
            'Revisa la recuperación en el aviso original.',
          );
        await tx.absenceNotice.upsert({
          where: { dojoId_studentId_date_slotId: key },
          create: { ...key, ...data, createdById: actorId },
          update: data,
        });
      }
      const row = await tx.schoolQuickRecord.create({
        data: {
          id: body.requestId,
          dojoId,
          studentId: body.studentId,
          actorId,
          kind: body.kind,
          date,
          slotId: body.slotId ?? '',
          note: body.note.trim(),
          payloadHash: hash,
        },
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'SchoolQuickRecord',
        row.id,
        'QUICK_RECORD_CREATED',
        body.kind + ' · ' + body.date,
      );
      return { id: row.id };
    });
  }
  async notes(dojoId: string, actorId: string, studentId?: string) {
    await assertTeachingAccess(this.prisma, dojoId, actorId);
    return this.prisma.schoolQuickRecord.findMany({
      where: { dojoId, ...(studentId ? { studentId } : {}) },
      select: {
        id: true,
        studentId: true,
        kind: true,
        date: true,
        note: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  async judgeBoard(dojoId: string, actorId: string, tournamentId: string) {
    const tournament = await this.prisma.tournament.findFirst({
      where: { id: tournamentId, dojoId, hosted: true },
      select: {
        id: true,
        title: true,
        date: true,
        categories: {
          select: {
            id: true,
            name: true,
            discipline: true,
            matches: { orderBy: [{ round: 'asc' }, { slot: 'asc' }] },
          },
        },
        entries: { select: { id: true, name: true, screenNumber: true } },
      },
    });
    if (!tournament) throw new NotFoundException('Torneo no encontrado.');
    const grants = await this.prisma.schoolFunctionGrant.findMany({
      where: {
        ...activeFunctionWhere(actorId, dojoId, ['TOURNAMENT_JUDGE']),
        tournamentId,
      },
    });
    const membership = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
      select: { role: true },
    });
    const staff =
      membership && ['PROFESSOR', 'INSTRUCTOR'].includes(membership.role);
    if (!staff) {
      await assertFunctionAccount(this.prisma, actorId);
      if (!grants.length)
        throw new ForbiddenException(
          'No tienes una asignación vigente en este torneo.',
        );
    }
    const categories = tournament.categories
      .map((category) => ({
        ...category,
        matches: category.matches.filter(
          (match) =>
            staff ||
            grants.some(
              (grant) => !grant.tatami || grant.tatami === match.tatami,
            ),
        ),
      }))
      .filter((category) => category.matches.length);
    const visible = new Set(
      categories.flatMap((category) =>
        category.matches.flatMap((match) =>
          [match.akaEntryId, match.aoEntryId].filter(Boolean),
        ),
      ),
    );
    return {
      ...tournament,
      entries: tournament.entries.filter(
        (entry) => staff || visible.has(entry.id),
      ),
      serverTime: new Date().toISOString(),
      categories,
    };
  }
  async result(
    dojoId: string,
    actorId: string,
    tournamentId: string,
    matchId: string,
    body: JudgeResultDto,
  ) {
    if (body.note.trim().length < 3)
      throw new BadRequestException('Indica el fundamento del resultado.');
    return this.tournaments.setDelegatedResult(
      dojoId,
      tournamentId,
      matchId,
      actorId,
      body,
    );
  }
}
