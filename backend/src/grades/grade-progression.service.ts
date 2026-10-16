import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class GradeProgressionService {
  constructor(private readonly prisma: PrismaService) {}

  async setCurrentGrade(
    params: {
      userId: string;
      dojoId: string;
      toGradeId: string;
      promotedById: string;
      examCallId?: string | null;
      notes?: string | null;
    },
    transaction?: Prisma.TransactionClient,
  ) {
    const db = transaction ?? this.prisma;
    const dojo = await db.dojo.findUnique({
      where: { id: params.dojoId },
      select: { id: true, styleId: true },
    });
    if (!dojo) throw new NotFoundException('Dojo no existe');

    const toGrade = await db.grade.findUnique({
      where: { id: params.toGradeId },
    });
    if (!toGrade || toGrade.styleId !== dojo.styleId) {
      throw new BadRequestException('Grado inválido para esta escuela');
    }

    const current = await db.studentGrade.findUnique({
      where: {
        userId_dojoId: { userId: params.userId, dojoId: params.dojoId },
      },
    });

    const fromGradeId = current?.gradeId ?? null;
    const changed = fromGradeId !== params.toGradeId;

    const apply = async (tx: Prisma.TransactionClient) => {
      const studentGrade = await tx.studentGrade.upsert({
        where: {
          userId_dojoId: { userId: params.userId, dojoId: params.dojoId },
        },
        update: {
          gradeId: params.toGradeId,
          ...(changed ? { stripes: 0 } : {}),
        },
        create: {
          userId: params.userId,
          dojoId: params.dojoId,
          gradeId: params.toGradeId,
        },
      });
      await tx.userStyle.upsert({
        where: {
          userId_styleId: { userId: params.userId, styleId: dojo.styleId },
        },
        update: { gradeId: params.toGradeId },
        create: {
          userId: params.userId,
          styleId: dojo.styleId,
          gradeId: params.toGradeId,
        },
      });
      if (changed)
        await tx.gradePromotion.create({
          data: {
            userId: params.userId,
            dojoId: params.dojoId,
            fromGradeId,
            toGradeId: params.toGradeId,
            examCallId: params.examCallId ?? null,
            promotedById: params.promotedById,
            notes: params.notes ?? null,
          },
        });
      return studentGrade;
    };
    const studentGrade = transaction
      ? await apply(transaction)
      : await this.prisma.$transaction(apply);

    return studentGrade;
  }

  async listHistory(dojoId: string, userId: string) {
    return this.prisma.gradePromotion.findMany({
      where: { dojoId, userId },
      orderBy: { promotedAt: 'desc' },
      include: {
        fromGrade: { select: { id: true, name: true, order: true } },
        toGrade: { select: { id: true, name: true, order: true } },
        promotedBy: { select: { id: true, name: true } },
        examCall: {
          select: {
            id: true,
            status: true,
            calledAt: true,
            certificateCode: true,
            finalScore: true,
          },
        },
      },
    });
  }
}
