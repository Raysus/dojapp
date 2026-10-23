import { Prisma } from '@prisma/client';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { SaveGradeRulesDto } from './dto/grade-rules.dto';
import {
  checkRequirements,
  GradeRule,
  RequirementCheck,
} from './grade-rules.logic';

export type GradeRuleView = {
  gradeId: string;
  name: string;
  order: number;
  minMonths: number | null;
  minClasses: number | null;
  minAge: number | null;
  stripes: number;
};

export type GradeEvaluation = {
  gradeId: string;
  stripes: number;
  maxStripes: number;
  nextGrade: { id: string; name: string } | null;
  since: string;
  requirements: RequirementCheck | null;
};

export type GradeStatusView = {
  currentGrade: { id: string; name: string } | null;
  evaluation: GradeEvaluation | null;
  stripeHistory: {
    id: string;
    stripe: number;
    awardedAt: string;
    awardedBy: string;
  }[];
};

type RuleRow = GradeRule & { stripes: number };

const nullIfZero = (value: number | null | undefined) => (value ? value : null);

@Injectable()
export class GradeRulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async list(dojoId: string, requesterId: string): Promise<GradeRuleView[]> {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    return this.readRules(dojoId);
  }

  async save(
    dojoId: string,
    requesterId: string,
    dto: SaveGradeRulesDto,
  ): Promise<GradeRuleView[]> {
    await this.authz.assertProfessorInDojo(requesterId, dojoId);
    const grades = await this.styleGrades(dojoId);
    const valid = new Set(grades.map((g) => g.id));
    const unknown = dto.items.find((item) => !valid.has(item.gradeId));
    if (unknown)
      throw new BadRequestException(
        'Ese grado no pertenece al estilo de la escuela',
      );

    await this.prisma.$transaction(
      dto.items.map((item) => {
        const data = {
          minMonths: nullIfZero(item.minMonths),
          minClasses: nullIfZero(item.minClasses),
          minAge: nullIfZero(item.minAge),
          stripes: item.stripes ?? 0,
        };
        return this.prisma.gradeRequirement.upsert({
          where: { dojoId_gradeId: { dojoId, gradeId: item.gradeId } },
          update: data,
          create: { dojoId, gradeId: item.gradeId, ...data },
        });
      }),
    );
    return this.readRules(dojoId);
  }

  async status(
    dojoId: string,
    studentId: string,
    requesterId: string,
  ): Promise<GradeStatusView> {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    return this.readStatus(dojoId, studentId);
  }

  async changeStripes(
    dojoId: string,
    studentId: string,
    requesterId: string,
    delta: 1 | -1,
  ) {
    await this.authz.assertInstructorInDojo(requesterId, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);

    const current = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      select: { id: true, gradeId: true, stripes: true },
    });
    if (!current)
      throw new BadRequestException('Primero asigna un grado al alumno');

    const rule = await this.prisma.gradeRequirement.findUnique({
      where: { dojoId_gradeId: { dojoId, gradeId: current.gradeId } },
      select: { stripes: true },
    });
    const max = rule?.stripes ?? 0;
    if (!max)
      throw new BadRequestException('Este grado no tiene tiras configuradas');

    const next = Math.min(max, Math.max(0, current.stripes + delta));
    if (next !== current.stripes) {
      if (next > current.stripes) {
        await this.prisma.$transaction([
          this.prisma.studentGrade.update({
            where: { id: current.id },
            data: { stripes: next },
          }),
          this.prisma.stripeAward.create({
            data: {
              dojoId,
              userId: studentId,
              gradeId: current.gradeId,
              stripe: next,
              awardedById: requesterId,
            },
          }),
        ]);
      } else {
        const last = await this.prisma.stripeAward.findFirst({
          where: {
            dojoId,
            userId: studentId,
            gradeId: current.gradeId,
            stripe: current.stripes,
          },
          orderBy: { awardedAt: 'desc' },
          select: { id: true },
        });
        await this.prisma.$transaction([
          this.prisma.studentGrade.update({
            where: { id: current.id },
            data: { stripes: next },
          }),
          ...(last
            ? [this.prisma.stripeAward.delete({ where: { id: last.id } })]
            : []),
        ]);
      }
    }
    return this.readStatus(dojoId, studentId);
  }

  /** Stripes and exam requirements for many students of one school, in a fixed number of queries. */
  async evaluate(
    dojoId: string,
    userIds: string[],
    now = new Date(),
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Map<string, GradeEvaluation>> {
    const result = new Map<string, GradeEvaluation>();
    if (!userIds.length) return result;

    const [grades, rules, current] = await Promise.all([
      this.styleGrades(dojoId, db),
      db.gradeRequirement.findMany({
        where: { dojoId },
        select: {
          gradeId: true,
          minMonths: true,
          minClasses: true,
          minAge: true,
          stripes: true,
        },
      }),
      db.studentGrade.findMany({
        where: { dojoId, userId: { in: userIds } },
        select: { userId: true, gradeId: true, stripes: true, createdAt: true },
      }),
    ]);
    if (!current.length) return result;

    const ruleByGrade = new Map<string, RuleRow>(
      rules.map((r) => [r.gradeId, r]),
    );
    const gradeIndex = new Map(grades.map((g, i) => [g.id, i]));
    const gradedIds = current.map((c) => c.userId);

    const [promotions, users] = await Promise.all([
      db.gradePromotion.findMany({
        where: { dojoId, userId: { in: gradedIds } },
        select: { userId: true, toGradeId: true, promotedAt: true },
        orderBy: { promotedAt: 'desc' },
      }),
      db.user.findMany({
        where: { id: { in: gradedIds } },
        select: { id: true, birthDate: true },
      }),
    ]);

    const sinceByUser = new Map<string, Date>();
    for (const row of current) {
      const promotion = promotions.find(
        (p) => p.userId === row.userId && p.toGradeId === row.gradeId,
      );
      sinceByUser.set(row.userId, promotion?.promotedAt ?? row.createdAt);
    }

    const needsClasses = current.some((row) => {
      const next = this.nextGradeOf(grades, gradeIndex, row.gradeId);
      return next && ruleByGrade.get(next.id)?.minClasses;
    });
    const classesByUser = new Map<string, number>();
    if (needsClasses) {
      const earliest = new Date(
        Math.min(...[...sinceByUser.values()].map((d) => d.getTime())),
      );
      const present = await db.attendance.findMany({
        where: {
          dojoId,
          userId: { in: gradedIds },
          present: true,
          date: { gte: startOfDay(earliest) },
        },
        select: { userId: true, date: true },
      });
      for (const row of present) {
        const since = sinceByUser.get(row.userId);
        if (since && row.date >= startOfDay(since)) {
          classesByUser.set(
            row.userId,
            (classesByUser.get(row.userId) ?? 0) + 1,
          );
        }
      }
    }

    const birthByUser = new Map(users.map((u) => [u.id, u.birthDate]));
    for (const row of current) {
      const next = this.nextGradeOf(grades, gradeIndex, row.gradeId);
      const since = sinceByUser.get(row.userId)!;
      const nextRule = next ? ruleByGrade.get(next.id) : undefined;
      result.set(row.userId, {
        gradeId: row.gradeId,
        stripes: row.stripes,
        maxStripes: ruleByGrade.get(row.gradeId)?.stripes ?? 0,
        nextGrade: next ? { id: next.id, name: next.name } : null,
        since: since.toISOString(),
        requirements: next
          ? checkRequirements(
              nextRule,
              {
                since,
                classesSince: classesByUser.get(row.userId) ?? 0,
                birthDate: birthByUser.get(row.userId) ?? null,
              },
              now,
            )
          : null,
      });
    }
    return result;
  }

  private nextGradeOf(
    grades: { id: string; name: string; order: number }[],
    gradeIndex: Map<string, number>,
    gradeId: string,
  ) {
    const index = gradeIndex.get(gradeId);
    return index === undefined ? null : (grades[index + 1] ?? null);
  }

  private async readStatus(
    dojoId: string,
    studentId: string,
  ): Promise<GradeStatusView> {
    const current = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      select: { grade: { select: { id: true, name: true } } },
    });
    if (!current)
      return { currentGrade: null, evaluation: null, stripeHistory: [] };

    const [evaluations, awards] = await Promise.all([
      this.evaluate(dojoId, [studentId]),
      this.prisma.stripeAward.findMany({
        where: { dojoId, userId: studentId, gradeId: current.grade.id },
        orderBy: { awardedAt: 'asc' },
        select: {
          id: true,
          stripe: true,
          awardedAt: true,
          awardedBy: { select: { name: true } },
        },
      }),
    ]);
    return {
      currentGrade: current.grade,
      evaluation: evaluations.get(studentId) ?? null,
      stripeHistory: awards.map((a) => ({
        id: a.id,
        stripe: a.stripe,
        awardedAt: a.awardedAt.toISOString(),
        awardedBy: a.awardedBy.name,
      })),
    };
  }

  private async styleGrades(
    dojoId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const dojo = await db.dojo.findUnique({
      where: { id: dojoId },
      select: { styleId: true },
    });
    if (!dojo) throw new NotFoundException('Escuela no encontrada');
    return db.grade.findMany({
      where: { styleId: dojo.styleId },
      orderBy: { order: 'asc' },
      select: { id: true, name: true, order: true },
    });
  }

  private async readRules(dojoId: string): Promise<GradeRuleView[]> {
    const [grades, rules] = await Promise.all([
      this.styleGrades(dojoId),
      this.prisma.gradeRequirement.findMany({ where: { dojoId } }),
    ]);
    const byGrade = new Map(rules.map((r) => [r.gradeId, r]));
    return grades.map((g) => {
      const rule = byGrade.get(g.id);
      return {
        gradeId: g.id,
        name: g.name,
        order: g.order,
        minMonths: rule?.minMonths ?? null,
        minClasses: rule?.minClasses ?? null,
        minAge: rule?.minAge ?? null,
        stripes: rule?.stripes ?? 0,
      };
    });
  }
}

function startOfDay(date: Date) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}
