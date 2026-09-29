import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class GradeProgressionService {
  constructor(private readonly prisma: PrismaService) {}

  async setCurrentGrade(params: {
    userId: string
    dojoId: string
    toGradeId: string
    promotedById: string
    examCallId?: string | null
    notes?: string | null
  }) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: params.dojoId },
      select: { id: true, styleId: true },
    })
    if (!dojo) throw new NotFoundException('Dojo no existe')

    const toGrade = await this.prisma.grade.findUnique({
      where: { id: params.toGradeId },
    })
    if (!toGrade || toGrade.styleId !== dojo.styleId) {
      throw new BadRequestException('Grado inválido para esta escuela')
    }

    const current = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId: params.userId, dojoId: params.dojoId } },
    })

    const fromGradeId = current?.gradeId ?? null
    const changed = fromGradeId !== params.toGradeId

    const [studentGrade] = await this.prisma.$transaction([
      this.prisma.studentGrade.upsert({
        where: { userId_dojoId: { userId: params.userId, dojoId: params.dojoId } },
        update: { gradeId: params.toGradeId, ...(changed ? { stripes: 0 } : {}) },
        create: {
          userId: params.userId,
          dojoId: params.dojoId,
          gradeId: params.toGradeId,
        },
      }),
      this.prisma.userStyle.upsert({
        where: { userId_styleId: { userId: params.userId, styleId: dojo.styleId } },
        update: { gradeId: params.toGradeId },
        create: {
          userId: params.userId,
          styleId: dojo.styleId,
          gradeId: params.toGradeId,
        },
      }),
      ...(changed
        ? [
            this.prisma.gradePromotion.create({
              data: {
                userId: params.userId,
                dojoId: params.dojoId,
                fromGradeId,
                toGradeId: params.toGradeId,
                examCallId: params.examCallId ?? null,
                promotedById: params.promotedById,
                notes: params.notes ?? null,
              },
            }),
          ]
        : []),
    ])

    return studentGrade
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
          select: { id: true, status: true, calledAt: true, certificateCode: true, finalScore: true },
        },
      },
    })
  }
}
