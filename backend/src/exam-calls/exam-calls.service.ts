import { assertParticipation } from '../authorization/student-access';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ExamCallStatus, Prisma } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { GradeProgressionService } from '../grades/grade-progression.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import type { ExamResult } from './dto/resolve-exam.dto';
import {
  finalScoreOf,
  newCertificateCode,
  normalizeScores,
} from './exam-rubric';

export type ExamCallInfo = {
  called: boolean
  calledAt: string | null
  targetGrade: string | null
  targetGradeId: string | null
  notes: string | null
}

@Injectable()
export class ExamCallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly grades: GradeProgressionService,
    private readonly push: PushService,
  ) {}

  async callStudent(
    dojoId: string,
    studentId: string,
    calledById: string,
    targetGradeId?: string,
    notes?: string,
  ) {
    await this.authz.assertInstructorInDojo(calledById, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);
    await this.prisma.$transaction((tx) =>
      assertParticipation(tx, dojoId, [studentId]),
    );

    if (targetGradeId) {
      const grade = await this.prisma.grade.findUnique({
        where: { id: targetGradeId },
        include: { style: { include: { dojos: { where: { id: dojoId } } } } },
      })

      if (!grade || grade.style.dojos.length === 0) {
        throw new NotFoundException('El grado objetivo no pertenece a esta escuela')
      }
    }

    const pending = await this.prisma.examCall.findFirst({
      where: { dojoId, userId: studentId, status: ExamCallStatus.PENDING },
    })

    const data = {
      status: ExamCallStatus.PENDING,
      calledById,
      targetGradeId: targetGradeId ?? null,
      notes: notes ?? null,
      calledAt: new Date(),
      resolvedAt: null,
      resolvedById: null,
    }

    const call = pending
      ? await this.prisma.examCall.update({
          where: { id: pending.id },
          data,
          include: { targetGrade: { select: { id: true, name: true } } },
        })
      : await this.prisma.examCall.create({
          data: { dojoId, userId: studentId, ...data },
          include: { targetGrade: { select: { id: true, name: true } } },
        })

    void this.push.notifyExamCalled(call).catch(() => undefined)

    return call
  }

  async cancelCall(dojoId: string, studentId: string, cancelledById: string) {
    await this.authz.assertInstructorInDojo(cancelledById, dojoId)
    await this.authz.assertStudentInDojo(studentId, dojoId)

    const existing = await this.pendingCall(dojoId, studentId)

    if (!existing) {
      return { cancelled: false }
    }

    await this.prisma.examCall.update({
      where: { id: existing.id },
      data: { status: ExamCallStatus.CANCELLED, resolvedAt: new Date(), resolvedById: cancelledById },
    })

    return { cancelled: true }
  }

  async clearPendingForStudent(dojoId: string, studentId: string) {
    await this.prisma.examCall.updateMany({
      where: {
        dojoId,
        userId: studentId,
        status: ExamCallStatus.PENDING,
      },
      data: { status: ExamCallStatus.CANCELLED, resolvedAt: new Date() },
    })
  }

  async resolveResult(
    dojoId: string,
    studentId: string,
    resolvedById: string,
    result: ExamResult,
    input: { notes?: string; scores?: Record<string, unknown>; finalScore?: number } = {},
  ) {
    await this.authz.assertInstructorInDojo(resolvedById, dojoId)
    await this.authz.assertStudentInDojo(studentId, dojoId)

    if (result === 'PASSED')
      await this.prisma.$transaction((tx) =>
        assertParticipation(tx, dojoId, [studentId]),
      );
    const pending = await this.pendingCall(dojoId, studentId);
    if (!pending) {
      throw new NotFoundException('Este alumno no tiene un llamado a examen pendiente')
    }

    const status =
      result === 'PASSED'
        ? ExamCallStatus.PASSED
        : result === 'FAILED'
          ? ExamCallStatus.FAILED
          : ExamCallStatus.DEFERRED
    const { notes } = input
    const scores = normalizeScores(input.scores)
    const finalScore = finalScoreOf(scores, input.finalScore)

    let targetGradeId = pending.targetGradeId
    if (result === 'PASSED') {
      targetGradeId = pending.targetGradeId ?? (await this.nextGradeId(dojoId, studentId))
      if (!targetGradeId) {
        throw new BadRequestException('No hay un grado objetivo para aprobar este examen')
      }
      await this.grades.setCurrentGrade({
        userId: studentId,
        dojoId,
        toGradeId: targetGradeId,
        promotedById: resolvedById,
        examCallId: pending.id,
        notes: notes ?? 'Aprobado en examen',
      })
    }

    const data = {
      status,
      targetGradeId,
      notes: notes ?? pending.notes,
      resolvedAt: new Date(),
      resolvedById,
      scores: scores ?? Prisma.DbNull,
      finalScore,
    }
    const include = {
      targetGrade: { select: { id: true, name: true, order: true } },
      user: { select: { id: true, name: true } },
    }

    if (result !== 'PASSED') {
      return this.prisma.examCall.update({ where: { id: pending.id }, data, include })
    }

    // Folio is sequential per school; retry if two exams close at the same time.
    for (let attempt = 0; ; attempt++) {
      const last = await this.prisma.examCall.aggregate({
        where: { dojoId },
        _max: { certificateNumber: true },
      })
      try {
        return await this.prisma.examCall.update({
          where: { id: pending.id },
          data: {
            ...data,
            certificateNumber: (last._max.certificateNumber ?? 0) + 1,
            certificateCode: newCertificateCode(),
          },
          include,
        })
      } catch (err) {
        const conflict =
          err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
        if (!conflict || attempt >= 4) throw err
      }
    }
  }

  /** Public diploma check: only what is printed on the diploma itself. */
  async getCertificate(code: string) {
    const call = await this.prisma.examCall.findUnique({
      where: { certificateCode: code.toUpperCase().replace(/[^A-Z0-9]/g, '') },
      select: {
        status: true,
        certificateNumber: true,
        certificateCode: true,
        resolvedAt: true,
        user: { select: { name: true } },
        targetGrade: { select: { name: true } },
        resolvedBy: { select: { name: true } },
        dojo: {
          select: {
            name: true,
            style: { select: { name: true } },
            organization: { select: { name: true } },
          },
        },
      },
    })
    if (!call || call.status !== ExamCallStatus.PASSED || !call.certificateCode) {
      throw new NotFoundException('No encontramos un diploma con ese código')
    }
    return {
      code: call.certificateCode,
      number: call.certificateNumber,
      studentName: call.user.name,
      grade: call.targetGrade?.name ?? '',
      dojoName: call.dojo.name,
      styleName: call.dojo.style.name,
      organizationName: call.dojo.organization?.name ?? null,
      issuedAt: call.resolvedAt?.toISOString() ?? null,
      signedBy: call.resolvedBy?.name ?? null,
    }
  }

  async listBoard(dojoId: string, requestedById: string) {
    await this.authz.assertInstructorInDojo(requestedById, dojoId)

    const calls = await this.prisma.examCall.findMany({
      where: { dojoId, status: ExamCallStatus.PENDING },
      orderBy: { calledAt: 'asc' },
      include: {
        user: { select: { id: true, name: true, email: true } },
        targetGrade: { select: { id: true, name: true, order: true } },
      },
    })

    const studentIds = calls.map(c => c.userId)
    const currentGrades = studentIds.length
      ? await this.prisma.studentGrade.findMany({
          where: { dojoId, userId: { in: studentIds } },
          include: { grade: { select: { id: true, name: true, order: true } } },
        })
      : []
    const gradeByUser = new Map(currentGrades.map(sg => [sg.userId, sg.grade]))

    return {
      dojoId,
      pending: calls.map(call => ({
        id: call.id,
        studentId: call.user.id,
        name: call.user.name,
        email: call.user.email,
        currentGrade: gradeByUser.get(call.userId) ?? null,
        targetGrade: call.targetGrade,
        calledAt: call.calledAt.toISOString(),
        notes: call.notes,
      })),
    }
  }

  async listHistory(dojoId: string, studentId: string) {
    return this.prisma.examCall.findMany({
      where: { dojoId, userId: studentId },
      orderBy: { calledAt: 'desc' },
      include: {
        targetGrade: { select: { id: true, name: true, order: true } },
        calledBy: { select: { id: true, name: true } },
        resolvedBy: { select: { id: true, name: true } },
      },
    })
  }

  async getForStudentInDojo(dojoId: string, studentId: string): Promise<ExamCallInfo> {
    const call = await this.pendingCall(dojoId, studentId)
    if (!call) {
      return {
        called: false,
        calledAt: null,
        targetGrade: null,
        targetGradeId: null,
        notes: null,
      }
    }

    const withGrade = await this.prisma.examCall.findUnique({
      where: { id: call.id },
      include: { targetGrade: { select: { id: true, name: true } } },
    })

    return {
      called: true,
      calledAt: withGrade!.calledAt.toISOString(),
      targetGrade: withGrade!.targetGrade?.name ?? null,
      targetGradeId: withGrade!.targetGrade?.id ?? null,
      notes: withGrade!.notes,
    }
  }

  async getPendingByDojos(userId: string, dojoIds: string[]) {
    if (!dojoIds.length) return new Map<string, ExamCallInfo>()

    const calls = await this.prisma.examCall.findMany({
      where: {
        userId,
        dojoId: { in: dojoIds },
        status: ExamCallStatus.PENDING,
      },
      include: {
        targetGrade: { select: { id: true, name: true } },
      },
    })

    const map = new Map<string, ExamCallInfo>()
    for (const call of calls) {
      map.set(call.dojoId, {
        called: true,
        calledAt: call.calledAt.toISOString(),
        targetGrade: call.targetGrade?.name ?? null,
        targetGradeId: call.targetGrade?.id ?? null,
        notes: call.notes,
      })
    }

    return map
  }

  private pendingCall(dojoId: string, studentId: string) {
    return this.prisma.examCall.findFirst({
      where: { dojoId, userId: studentId, status: ExamCallStatus.PENDING },
    })
  }

  private async nextGradeId(dojoId: string, studentId: string) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { styleId: true },
    })
    if (!dojo) return null

    const current = await this.prisma.studentGrade.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      include: { grade: true },
    })
    if (!current) return null

    const next = await this.prisma.grade.findFirst({
      where: { styleId: dojo.styleId, order: current.grade.order + 1 },
      select: { id: true },
    })
    return next?.id ?? null
  }
}
