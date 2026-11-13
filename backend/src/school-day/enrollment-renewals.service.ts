import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  guardianManaged,
  participationState,
} from '../authorization/student-access';
import { dayKey } from '../finance/finance.util';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  continuityAudit,
  schoolLock,
  staffAccess,
  studentAccess,
  validDay,
} from '../school-management/continuity-access';
import {
  CreateRenewalSeasonDto,
  RespondToRenewalDto,
} from './enrollment-renewals.dto';

const seasonFields = {
  id: true,
  title: true,
  startsOn: true,
  endsOn: true,
  closedAt: true,
  _count: { select: { responses: true } },
} satisfies Prisma.EnrollmentRenewalSeasonSelect;

function seasonView(
  row: Prisma.EnrollmentRenewalSeasonGetPayload<{
    select: typeof seasonFields;
  }>,
  today: Date,
) {
  const status =
    row.closedAt || row.endsOn < today
      ? 'CLOSED'
      : row.startsOn > today
        ? 'SCHEDULED'
        : 'OPEN';
  return {
    id: row.id,
    title: row.title,
    startsOn: dayKey(row.startsOn),
    endsOn: dayKey(row.endsOn),
    status,
    invited: row._count.responses,
  };
}

function openWindow(today: Date) {
  return { closedAt: null, startsOn: { lte: today }, endsOn: { gte: today } };
}

async function renewalChecks(
  tx: Prisma.TransactionClient,
  dojoId: string,
  studentId: string,
  today: Date,
) {
  const [participation, requirements, documents] = await Promise.all([
    participationState(tx, dojoId, studentId),
    tx.enrollmentRequirement.findMany({
      where: { dojoId, forStudents: true, required: true, archivedAt: null },
      select: { id: true, title: true, expiryRequired: true },
      orderBy: { createdAt: 'asc' },
    }),
    tx.studentDocument.findMany({
      where: {
        dojoId,
        studentId,
        status: 'ACCEPTED',
        withdrawnAt: null,
        OR: [{ validUntil: null }, { validUntil: { gte: today } }],
      },
      select: { requirementId: true, validUntil: true },
    }),
  ]);
  return {
    needsConsents: participation !== 'ACTIVE',
    missingDocuments: requirements
      .filter(
        (requirement) =>
          !documents.some(
            (document) =>
              document.requirementId === requirement.id &&
              (!requirement.expiryRequired || document.validUntil !== null),
          ),
      )
      .map((requirement) => requirement.title),
  };
}

@Injectable()
export class EnrollmentRenewalsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(dojoId: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actor, true);
      const today = new Date(nowInChile().date);
      const rows = await tx.enrollmentRenewalSeason.findMany({
        where: { dojoId },
        select: seasonFields,
        orderBy: [{ startsOn: 'desc' }, { id: 'asc' }],
      });
      return rows.map((row) => seasonView(row, today));
    });
  }

  async detail(dojoId: string, seasonId: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actor, true);
      const season = await tx.enrollmentRenewalSeason.findFirst({
        where: { id: seasonId, dojoId },
        select: seasonFields,
      });
      if (!season) throw new NotFoundException('Temporada no encontrada.');
      const rows = await tx.enrollmentRenewal.findMany({
        where: { seasonId },
        select: {
          studentId: true,
          student: { select: { name: true } },
          decision: true,
          respondedAt: true,
        },
        orderBy: [{ student: { name: 'asc' } }, { studentId: 'asc' }],
      });
      return {
        ...seasonView(season, new Date(nowInChile().date)),
        responses: rows.map(({ student, ...row }) => ({
          ...row,
          name: student.name,
        })),
      };
    });
  }

  async create(dojoId: string, actor: string, dto: CreateRenewalSeasonDto) {
    const startsOn = validDay(dto.startsOn, true);
    const endsOn = validDay(dto.endsOn);
    const title = dto.title.trim();
    if (!title || endsOn < startsOn)
      throw new BadRequestException(
        'Indica un nombre y un plazo de respuesta válido.',
      );
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      if (
        await tx.enrollmentRenewalSeason.count({
          where: {
            dojoId,
            closedAt: null,
            startsOn: { lte: endsOn },
            endsOn: { gte: startsOn },
          },
        })
      )
        throw new ConflictException(
          'Ya hay una temporada con un plazo que coincide con esas fechas.',
        );
      const students = await tx.dojoMembership.findMany({
        where: { dojoId, role: 'STUDENT' },
        select: { userId: true },
      });
      if (!students.length)
        throw new ConflictException(
          'La escuela aún no tiene alumnos matriculados.',
        );
      const season = await tx.enrollmentRenewalSeason.create({
        data: {
          dojoId,
          title,
          startsOn,
          endsOn,
          responses: {
            createMany: {
              data: students.map(({ userId }) => ({ studentId: userId })),
            },
          },
        },
        select: seasonFields,
      });
      await continuityAudit(
        tx,
        dojoId,
        actor,
        'enrollment-renewal-season',
        season.id,
        'enrollment-renewal.open',
        `Creó el plazo de renovación para ${students.length} alumnos`,
      );
      return seasonView(season, new Date(nowInChile().date));
    });
  }

  async close(dojoId: string, seasonId: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      const season = await tx.enrollmentRenewalSeason.findFirst({
        where: { id: seasonId, dojoId },
      });
      if (!season) throw new NotFoundException('Temporada no encontrada.');
      if (!season.closedAt && season.endsOn >= new Date(nowInChile().date)) {
        await tx.enrollmentRenewalSeason.update({
          where: { id: seasonId },
          data: { closedAt: new Date() },
        });
        await continuityAudit(
          tx,
          dojoId,
          actor,
          'enrollment-renewal-season',
          seasonId,
          'enrollment-renewal.close',
          'Cerró el plazo de renovación',
        );
      }
      return { ok: true };
    });
  }

  async current(dojoId: string, studentId: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await studentAccess(tx, dojoId, studentId, actor);
      const today = new Date(nowInChile().date);
      const renewal = await tx.enrollmentRenewal.findFirst({
        where: { studentId, season: { dojoId, ...openWindow(today) } },
        select: {
          decision: true,
          season: { select: { id: true, title: true, endsOn: true } },
        },
      });
      if (!renewal) return null;
      const student = await tx.user.findUniqueOrThrow({
        where: { id: studentId },
        select: { birthDate: true, accessMode: true },
      });
      return {
        id: renewal.season.id,
        title: renewal.season.title,
        endsOn: dayKey(renewal.season.endsOn),
        decision: renewal.decision,
        canRespond: actor !== studentId || !guardianManaged(student),
        ...(await renewalChecks(tx, dojoId, studentId, today)),
      };
    });
  }

  async respond(
    dojoId: string,
    studentId: string,
    seasonId: string,
    actor: string,
    dto: RespondToRenewalDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await studentAccess(tx, dojoId, studentId, actor, true);
      const today = new Date(nowInChile().date);
      const renewal = await tx.enrollmentRenewal.findFirst({
        where: {
          seasonId,
          studentId,
          season: { dojoId, ...openWindow(today) },
        },
        select: { decision: true },
      });
      if (!renewal)
        throw new ConflictException(
          'El plazo de renovación ya no está disponible para este alumno.',
        );
      if (dto.decision === 'CONTINUE') {
        if (!dto.reviewedDetails)
          throw new BadRequestException(
            'Confirma que revisaste tus datos de contacto.',
          );
        const checks = await renewalChecks(tx, dojoId, studentId, today);
        if (checks.needsConsents || checks.missingDocuments.length) {
          throw new ConflictException(
            'Completa las autorizaciones y los documentos obligatorios antes de confirmar.',
          );
        }
      }
      if (renewal.decision !== dto.decision) {
        await tx.enrollmentRenewal.update({
          where: { seasonId_studentId: { seasonId, studentId } },
          data: { decision: dto.decision, respondedAt: new Date() },
        });
        await continuityAudit(
          tx,
          dojoId,
          actor,
          'enrollment-renewal-season',
          seasonId,
          'enrollment-renewal.respond',
          `${studentId}: ${dto.decision === 'CONTINUE' ? 'confirmó continuidad y revisión de datos' : 'informó que no continuará'}`,
        );
      }
      return { decision: dto.decision };
    });
  }
}
