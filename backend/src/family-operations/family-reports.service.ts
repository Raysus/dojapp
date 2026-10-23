import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { FamilyAccessService } from '../authorization/family-access.service';
import { FamilyReportDto } from './family-operations.dto';
function range(period: string) {
  if (
    !/^\d{4}-(0[1-9]|1[0-2])$/.test(period) ||
    Number(period.slice(0, 4)) < 2000 ||
    Number(period.slice(0, 4)) > 2100
  )
    throw new BadRequestException('Mes inválido');
  const from = new Date(period + '-01T00:00:00Z');
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  return { gte: from, lt: to };
}
@Injectable()
export class FamilyReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly family: FamilyAccessService,
  ) {}
  private async snapshot(
    tx: Prisma.TransactionClient,
    dojoId: string,
    studentId: string,
    period: string,
  ) {
    const dates = range(period);
    const [attendance, promotions] = await Promise.all([
      tx.attendance.findMany({
        where: { dojoId, userId: studentId, date: dates },
        select: { present: true, late: true },
      }),
      tx.gradePromotion.findMany({
        where: { dojoId, userId: studentId, promotedAt: dates },
        select: { promotedAt: true, toGrade: { select: { name: true } } },
        orderBy: { promotedAt: 'asc' },
      }),
    ]);
    return {
      recorded: attendance.length,
      present: attendance.filter((a) => a.present).length,
      late: attendance.filter((a) => a.present && a.late).length,
      promotions: promotions.map((p) => ({
        date: p.promotedAt.toISOString().slice(0, 10),
        grade: p.toGrade.name,
      })),
      capturedAt: new Date().toISOString(),
    };
  }
  async read(
    dojoId: string,
    studentId: string,
    actorId: string,
    period: string,
  ) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    range(period);
    const report = await this.prisma.studentFamilyReport.findUnique({
      where: { dojoId_studentId_period: { dojoId, studentId, period } },
    });
    return {
      report,
      preview: await this.snapshot(this.prisma, dojoId, studentId, period),
    };
  }
  async save(
    dojoId: string,
    studentId: string,
    actorId: string,
    dto: FamilyReportDto,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    range(dto.period);
    if (dto.publish && (!dto.summary.trim() || !dto.goals.trim()))
      throw new BadRequestException(
        'Escribe los comentarios y próximos objetivos antes de publicar',
      );
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      const current = await tx.studentFamilyReport.findUnique({
        where: {
          dojoId_studentId_period: { dojoId, studentId, period: dto.period },
        },
      });
      if (current && current.updatedAt.toISOString() !== dto.expectedUpdatedAt)
        throw new ConflictException(
          'El informe cambió en otro dispositivo. Vuelve a cargarlo antes de guardar.',
        );
      if (!current && dto.expectedUpdatedAt)
        throw new ConflictException('El informe ya no está disponible');
      const snapshot = await this.snapshot(tx, dojoId, studentId, dto.period);
      const data = {
        authorId: actorId,
        summary: dto.summary.trim(),
        goals: dto.goals.trim(),
        snapshot: snapshot as Prisma.InputJsonValue,
        publishedAt: dto.publish ? new Date() : null,
        noticePending: dto.publish
          ? !current?.publishedAt || current.noticePending
          : false,
        noticeVersion:
          (current?.noticeVersion ?? 0) +
          (dto.publish && !current?.publishedAt ? 1 : 0),
      };
      const report = await tx.studentFamilyReport.upsert({
        where: {
          dojoId_studentId_period: { dojoId, studentId, period: dto.period },
        },
        create: { dojoId, studentId, period: dto.period, ...data },
        update: data,
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'FAMILY_REPORT',
          entityId: report.id,
          action: dto.publish ? 'family.report.publish' : 'family.report.draft',
          summary: `Informe ${dto.period} ${dto.publish ? 'publicado para la familia' : 'guardado como borrador privado'}`,
        },
      });
      return { report, preview: snapshot };
    });
  }
  async published(dojoId: string, studentId: string, actorId: string) {
    if (actorId === studentId)
      await this.authz.assertStudentInDojo(studentId, dojoId);
    else await this.family.assertGuardian(actorId, studentId, dojoId);
    return this.prisma.studentFamilyReport.findMany({
      where: { dojoId, studentId, publishedAt: { not: null } },
      select: {
        id: true,
        period: true,
        summary: true,
        goals: true,
        snapshot: true,
        publishedAt: true,
      },
      orderBy: { period: 'desc' },
      take: 12,
    });
  }
}
