import { assertParticipation } from '../authorization/student-access';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
  NotFoundException,
} from '@nestjs/common';
import { ExamCallStatus, Prisma } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { GradeProgressionService } from '../grades/grade-progression.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScopedAccessService } from '../authorization/scoped-access.service';
import { PushService } from '../push/push.service';
import type { ExamResult } from './dto/resolve-exam.dto';
import { theoryForNewCall, assertTheoryPassed } from './exam-theory.rules';
import {
  finalScoreOf,
  newCertificateCode,
  normalizeScores,
  validateRubric,
  evaluateRubric,
  type ExamRubric,
} from './exam-rubric';

export type ExamCallInfo = {
  id?: string;
  updatedAt?: string;
  rubric?: Prisma.JsonValue | null;
  called: boolean;
  calledAt: string | null;
  targetGrade: string | null;
  targetGradeId: string | null;
  notes: string | null;
};

@Injectable()
export class ExamCallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly grades: GradeProgressionService,
    private readonly push: PushService,
    @Optional() private readonly scoped?: ScopedAccessService,
  ) {}

  async getRubrics(dojoId: string, actorId: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const dojo = await this.prisma.dojo.findUniqueOrThrow({
      where: { id: dojoId },
      select: { examRubrics: true },
    });
    return { rubrics: dojo.examRubrics ?? {} };
  }

  async saveRubric(
    dojoId: string,
    gradeId: string,
    actorId: string,
    body: unknown,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    let rubric: ExamRubric;
    try {
      rubric = validateRubric(body);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`;
      const dojo = await tx.dojo.findUniqueOrThrow({
        where: { id: dojoId },
        select: { styleId: true, examRubrics: true },
      });
      const grade = await tx.grade.findFirst({
        where: { id: gradeId, styleId: dojo.styleId },
      });
      if (!grade)
        throw new BadRequestException('Grado inválido para esta escuela');
      const previous = (dojo.examRubrics ?? {}) as Record<
        string,
        Prisma.JsonValue
      >;
      await tx.dojo.update({
        where: { id: dojoId },
        data: {
          examRubrics: {
            ...previous,
            [gradeId]: rubric,
          },
        },
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          action: 'exam.rubric.updated',
          summary: `Pauta actualizada para ${grade.name}`,
          entity: 'Grade',
          entityId: gradeId,
        },
      });
      return { rubric };
    });
  }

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
      });

      if (!grade || grade.style.dojos.length === 0) {
        throw new NotFoundException(
          'El grado objetivo no pertenece a esta escuela',
        );
      }
    }

    const call = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`;
      const staff = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${calledById} AND "role" IN ('PROFESSOR','INSTRUCTOR') FOR SHARE`;
      if (!staff.length)
        throw new ForbiddenException(
          'Ya no tienes permiso para convocar alumnos en esta escuela',
        );
      await assertParticipation(tx, dojoId, [studentId]);
      const pending = await tx.examCall.findFirst({
        where: { dojoId, userId: studentId, status: ExamCallStatus.PENDING },
      });

      const effectiveGradeId =
        targetGradeId ?? (await this.nextGradeId(dojoId, studentId, tx));
      const dojoRubrics = await tx.dojo.findUniqueOrThrow({
        where: { id: dojoId },
        select: { examRubrics: true, styleId: true },
      });
      if (
        effectiveGradeId &&
        !(await tx.grade.findFirst({
          where: { id: effectiveGradeId, styleId: dojoRubrics.styleId },
          select: { id: true },
        }))
      )
        throw new BadRequestException(
          'El grado objetivo ya no pertenece a esta escuela',
        );
      const rubric = (
        dojoRubrics.examRubrics as Record<string, Prisma.JsonValue> | null
      )?.[effectiveGradeId ?? ''];
      const data = {
        rubricSnapshot: rubric ?? Prisma.DbNull,
        scores: Prisma.DbNull,
        finalScore: null,
        status: ExamCallStatus.PENDING,
        calledById,
        targetGradeId: effectiveGradeId ?? null,
        notes: notes ?? null,
        calledAt: new Date(),
        resolvedAt: null,
        resolvedById: null,
      };

      // Re-sending the same call preserves its theory rules, deadline and attempts.
      // A different target grade starts a new call and retains the old history.
      if (pending && pending.targetGradeId === (effectiveGradeId ?? null)) {
        return tx.examCall.update({
          where: { id: pending.id },
          data,
          include: { targetGrade: { select: { id: true, name: true } } },
        });
      }
      if (pending) {
        await tx.examCall.update({
          where: { id: pending.id },
          data: {
            status: ExamCallStatus.CANCELLED,
            resolvedAt: new Date(),
            resolvedById: calledById,
          },
        });
      }
      const theory = await theoryForNewCall(
        tx,
        dojoId,
        effectiveGradeId ?? null,
      );
      const created = await tx.examCall.create({
        data: {
          dojoId,
          userId: studentId,
          ...data,
          theoryRequired: Boolean(theory),
          theoryDeadline: theory
            ? new Date(
                data.calledAt.getTime() + theory.daysToComplete * 86400000,
              )
            : null,
        },
        include: { targetGrade: { select: { id: true, name: true } } },
      });
      if (theory) {
        await tx.examTheoryAssignment.create({
          data: {
            callId: created.id,
            dojoId,
            studentId,
            snapshot: theory,
          },
        });
      }
      return created;
    });

    void this.push.notifyExamCalled(call).catch(() => undefined);

    return call;
  }

  async cancelCall(dojoId: string, studentId: string, cancelledById: string) {
    await this.authz.assertInstructorInDojo(cancelledById, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`;
      const existing = await tx.examCall.findFirst({
        where: { dojoId, userId: studentId, status: ExamCallStatus.PENDING },
      });
      if (!existing) return { cancelled: false };
      await tx.examCall.update({
        where: { id: existing.id },
        data: {
          status: ExamCallStatus.CANCELLED,
          resolvedAt: new Date(),
          resolvedById: cancelledById,
        },
      });
      return { cancelled: true };
    });
  }

  async clearPendingForStudent(dojoId: string, studentId: string) {
    await this.prisma.examCall.updateMany({
      where: {
        dojoId,
        userId: studentId,
        status: ExamCallStatus.PENDING,
      },
      data: { status: ExamCallStatus.CANCELLED, resolvedAt: new Date() },
    });
  }

  async resolveResult(
    dojoId: string,
    studentId: string,
    resolvedById: string,
    result: ExamResult,
    input: {
      notes?: string;
      scores?: Record<string, unknown>;
      finalScore?: number;
      callId?: string;
      requestId?: string;
      expectedUpdatedAt?: string;
      academicAccess?: boolean;
    } = {},
  ) {
    if (input.academicAccess) {
      if (!this.scoped) throw new ForbiddenException();
      await this.scoped.assertAcademic(
        resolvedById,
        dojoId,
        'exam.result.write',
        undefined,
        input.callId,
      );
      if (!input.callId || !input.expectedUpdatedAt || !input.requestId)
        throw new BadRequestException(
          'Selecciona la convocatoria vigente antes de evaluar',
        );
    } else await this.authz.assertInstructorInDojo(resolvedById, dojoId);
    await this.authz.assertStudentInDojo(studentId, dojoId);

    if (input.requestId && (!input.callId || !input.expectedUpdatedAt))
      throw new BadRequestException('Falta la versión de la convocatoria');
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          // Serialize exam resolution and folio allocation per school. Promotion and diploma commit together.
          await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`;
          if (input.academicAccess)
            await this.scoped!.assertAcademic(
              resolvedById,
              dojoId,
              'exam.result.write',
              tx,
              input.callId,
            );
          const include = {
            targetGrade: { select: { id: true, name: true, order: true } },
            user: { select: { id: true, name: true } },
          };
          if (input.requestId) {
            const received = await tx.examCall.findUnique({
              where: { resolutionKey: input.requestId },
              include,
            });
            if (received) {
              if (
                received.dojoId !== dojoId ||
                received.userId !== studentId ||
                received.resolvedById !== resolvedById ||
                received.status !== result ||
                received.id !== input.callId
              )
                throw new ConflictException(
                  'Este envío corresponde a otra evaluación',
                );
              return received;
            }
          }
          await tx.$queryRaw`SELECT "id" FROM "ExamCall" WHERE "dojoId" = ${dojoId} AND "userId" = ${studentId} AND "status" = 'PENDING' FOR UPDATE`;
          const pending = await tx.examCall.findFirst({
            where: {
              dojoId,
              userId: studentId,
              status: ExamCallStatus.PENDING,
            },
          });
          if (!pending) {
            if (input.callId)
              throw new ConflictException(
                'La convocatoria ya fue resuelta o cancelada. Actualiza y revisa el borrador.',
              );
            throw new NotFoundException(
              'Este alumno no tiene un llamado a examen pendiente',
            );
          }
          if (
            (input.callId && pending.id !== input.callId) ||
            (input.expectedUpdatedAt &&
              pending.updatedAt.toISOString() !== input.expectedUpdatedAt)
          )
            throw new ConflictException(
              'La convocatoria cambió desde la descarga. Revisa el borrador con la versión actual.',
            );
          if (result === 'PASSED') {
            await assertParticipation(tx, dojoId, [studentId]);
            await assertTheoryPassed(tx, pending.id, pending.theoryRequired);
          }
          const scores = normalizeScores(input.scores);
          let finalScore = finalScoreOf(scores, input.finalScore);
          if (pending.rubricSnapshot && result !== 'DEFERRED') {
            try {
              const evaluated = evaluateRubric(
                validateRubric(pending.rubricSnapshot),
                scores,
              );
              finalScore = evaluated.score;
              if (result === 'PASSED' && !evaluated.passes)
                throw new Error(
                  'Las notas no cumplen la nota final o los mínimos de la pauta',
                );
            } catch (e) {
              throw new BadRequestException((e as Error).message);
            }
          }
          let targetGradeId = pending.targetGradeId;
          if (result === 'PASSED') {
            const dojo = await tx.dojo.findUniqueOrThrow({
              where: { id: dojoId },
              select: { styleId: true },
            });
            if (!targetGradeId) {
              const current = await tx.studentGrade.findUnique({
                where: { userId_dojoId: { userId: studentId, dojoId } },
                include: { grade: true },
              });
              const next = current
                ? await tx.grade.findFirst({
                    where: {
                      styleId: dojo.styleId,
                      order: current.grade.order + 1,
                    },
                    select: { id: true },
                  })
                : null;
              targetGradeId = next?.id ?? null;
            }
            if (!targetGradeId)
              throw new BadRequestException(
                'No hay un grado objetivo para aprobar este examen',
              );
            await this.grades.setCurrentGrade(
              {
                userId: studentId,
                dojoId,
                toGradeId: targetGradeId,
                promotedById: resolvedById,
                examCallId: pending.id,
                notes: input.notes ?? 'Aprobado en examen',
              },
              tx,
            );
          }
          const last =
            result === 'PASSED'
              ? await tx.examCall.aggregate({
                  where: { dojoId },
                  _max: { certificateNumber: true },
                })
              : null;
          const saved = await tx.examCall.update({
            where: { id: pending.id },
            data: {
              status: result,
              targetGradeId,
              notes: input.notes ?? pending.notes,
              resolvedAt: new Date(),
              resolvedById,
              scores: scores ?? Prisma.DbNull,
              finalScore,
              resolutionKey: input.requestId ?? null,
              ...(result === 'PASSED'
                ? {
                    certificateNumber: (last!._max.certificateNumber ?? 0) + 1,
                    certificateCode: newCertificateCode(),
                  }
                : {}),
            },
            include,
          });
          await tx.auditEvent.create({
            data: {
              dojoId,
              actorId: resolvedById,
              action: 'exam.resolved',
              summary: `Examen ${result} · ${studentId}`,
              entity: 'ExamCall',
              entityId: pending.id,
            },
          });
          return saved;
        });
      } catch (e) {
        if (
          !(e instanceof Prisma.PrismaClientKnownRequestError) ||
          e.code !== 'P2002' ||
          attempt >= 4
        )
          throw e;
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
    });
    if (
      !call ||
      call.status !== ExamCallStatus.PASSED ||
      !call.certificateCode
    ) {
      throw new NotFoundException('No encontramos un diploma con ese código');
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
    };
  }

  async listBoard(
    dojoId: string,
    requestedById: string,
    academicAccess = false,
  ) {
    if (academicAccess) {
      if (!this.scoped) throw new ForbiddenException();
      await this.scoped.assertAcademic(
        requestedById,
        dojoId,
        'exam.board.read',
      );
    } else await this.authz.assertInstructorInDojo(requestedById, dojoId);

    const allowedCalls = academicAccess
      ? await this.scoped!.examScope(requestedById, dojoId, 'exam.board.read')
      : null;
    const resultCalls = academicAccess
      ? await this.scoped!.examScope(requestedById, dojoId, 'exam.result.write')
      : null;
    const calls = await this.prisma.examCall.findMany({
      where: {
        dojoId,
        status: ExamCallStatus.PENDING,
        ...(allowedCalls !== null ? { id: { in: allowedCalls } } : {}),
      },
      orderBy: { calledAt: 'asc' },
      include: {
        user: { select: { id: true, name: true, email: true } },
        targetGrade: { select: { id: true, name: true, order: true } },
        theoryAssignment: {
          select: {
            attempts: {
              where: { passed: true, submittedAt: { not: null } },
              take: 1,
              select: { id: true },
            },
          },
        },
      },
    });

    const studentIds = calls.map((c) => c.userId);
    const currentGrades = studentIds.length
      ? await this.prisma.studentGrade.findMany({
          where: { dojoId, userId: { in: studentIds } },
          include: { grade: { select: { id: true, name: true, order: true } } },
        })
      : [];
    const gradeByUser = new Map(
      currentGrades.map((sg) => [sg.userId, sg.grade]),
    );

    return {
      dojoId,
      pending: calls.map((call) => ({
        id: call.id,
        ...(academicAccess
          ? {
              canResolve: resultCalls === null || resultCalls.includes(call.id),
            }
          : {}),
        updatedAt: call.updatedAt.toISOString(),
        rubric: call.rubricSnapshot,
        theory: {
          required: call.theoryRequired,
          passed: Boolean(call.theoryAssignment?.attempts.length),
          deadline: call.theoryDeadline?.toISOString() ?? null,
        },
        studentId: call.user.id,
        name: call.user.name,
        email: academicAccess ? undefined : call.user.email,
        currentGrade: gradeByUser.get(call.userId) ?? null,
        targetGrade: call.targetGrade,
        calledAt: call.calledAt.toISOString(),
        notes: academicAccess ? null : call.notes,
      })),
    };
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
    });
  }

  async getForStudentInDojo(
    dojoId: string,
    studentId: string,
  ): Promise<ExamCallInfo> {
    const call = await this.pendingCall(dojoId, studentId);
    if (!call) {
      return {
        called: false,
        calledAt: null,
        targetGrade: null,
        targetGradeId: null,
        notes: null,
      };
    }

    const withGrade = await this.prisma.examCall.findUnique({
      where: { id: call.id },
      include: { targetGrade: { select: { id: true, name: true } } },
    });

    return {
      id: withGrade!.id,
      updatedAt: withGrade!.updatedAt.toISOString(),
      rubric: withGrade!.rubricSnapshot,
      called: true,
      calledAt: withGrade!.calledAt.toISOString(),
      targetGrade: withGrade!.targetGrade?.name ?? null,
      targetGradeId: withGrade!.targetGrade?.id ?? null,
      notes: withGrade!.notes,
    };
  }

  async getPendingByDojos(userId: string, dojoIds: string[]) {
    if (!dojoIds.length) return new Map<string, ExamCallInfo>();

    const calls = await this.prisma.examCall.findMany({
      where: {
        userId,
        dojoId: { in: dojoIds },
        status: ExamCallStatus.PENDING,
      },
      include: {
        targetGrade: { select: { id: true, name: true } },
      },
    });

    const map = new Map<string, ExamCallInfo>();
    for (const call of calls) {
      map.set(call.dojoId, {
        called: true,
        calledAt: call.calledAt.toISOString(),
        targetGrade: call.targetGrade?.name ?? null,
        targetGradeId: call.targetGrade?.id ?? null,
        notes: call.notes,
      });
    }

    return map;
  }

  private pendingCall(dojoId: string, studentId: string) {
    return this.prisma.examCall.findFirst({
      where: { dojoId, userId: studentId, status: ExamCallStatus.PENDING },
    });
  }

  private async nextGradeId(
    dojoId: string,
    studentId: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const dojo = await tx.dojo.findUnique({
      where: { id: dojoId },
      select: { styleId: true },
    });
    if (!dojo) return null;

    const current = await tx.studentGrade.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      include: { grade: true },
    });
    if (!current) return null;

    const next = await tx.grade.findFirst({
      where: { styleId: dojo.styleId, order: current.grade.order + 1 },
      select: { id: true },
    });
    return next?.id ?? null;
  }
}
