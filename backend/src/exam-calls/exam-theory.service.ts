import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import {
  assertParticipation,
  guardianManaged,
  isMinor,
} from '../authorization/student-access';
import { PrismaService } from '../prisma/prisma.service';
import {
  theoryAnswers,
  validateTheory,
  type TheoryContent,
} from './exam-theory.rules';

@Injectable()
export class ExamTheoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  async settings(dojoId: string, actorId: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const dojo = await this.prisma.dojo.findUniqueOrThrow({
      where: { id: dojoId },
      select: { examTheoryEnabled: true, styleId: true },
    });
    const [grades, rows] = await Promise.all([
      this.prisma.grade.findMany({
        where: { styleId: dojo.styleId },
        orderBy: { order: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.examTheoryQuestionnaire.findMany({
        where: { dojoId },
        orderBy: { version: 'desc' },
      }),
    ]);
    return {
      enabled: dojo.examTheoryEnabled,
      grades: grades.map((grade) => ({
        ...grade,
        questionnaire: rows.find((r) => r.gradeId === grade.id) ?? null,
      })),
    };
  }
  async saveSettings(dojoId: string, actorId: string, body: unknown) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const v = this.object(body);
    if (typeof v.enabled !== 'boolean')
      throw new BadRequestException(
        'Indica si la evaluación teórica está activada',
      );
    const enabled = v.enabled;
    return this.prisma.$transaction(async (tx) => {
      await this.lockDojo(tx, dojoId);
      await this.professor(tx, dojoId, actorId);
      await tx.dojo.update({
        where: { id: dojoId },
        data: { examTheoryEnabled: enabled },
      });
      await this.audit(
        tx,
        dojoId,
        actorId,
        'exam.theory.settings',
        'Dojo',
        dojoId,
        enabled
          ? 'Teoría activada para nuevas convocatorias'
          : 'Teoría desactivada para nuevas convocatorias',
      );
      return { enabled };
    });
  }
  async saveQuestionnaire(
    dojoId: string,
    gradeId: string,
    actorId: string,
    body: unknown,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const v = this.object(body);
    if (typeof v.required !== 'boolean')
      throw new BadRequestException('Indica si este grado requiere teoría');
    const content = validateTheory(v.content);
    if (v.expectedVersion !== null && !Number.isInteger(v.expectedVersion))
      throw new BadRequestException('Falta la versión del cuestionario');
    return this.prisma.$transaction(async (tx) => {
      await this.lockDojo(tx, dojoId);
      await this.professor(tx, dojoId, actorId);
      const dojo = await tx.dojo.findUniqueOrThrow({
        where: { id: dojoId },
        select: { styleId: true },
      });
      const grade = await tx.grade.findFirst({
        where: { id: gradeId, styleId: dojo.styleId },
      });
      if (!grade)
        throw new BadRequestException('El grado no pertenece a esta escuela');
      const latest = await tx.examTheoryQuestionnaire.findFirst({
        where: { dojoId, gradeId },
        orderBy: { version: 'desc' },
      });
      if ((latest?.version ?? null) !== v.expectedVersion)
        throw new ConflictException(
          'Otro profesor actualizó el cuestionario. Actualiza antes de guardar',
        );
      const row = await tx.examTheoryQuestionnaire.create({
        data: {
          dojoId,
          gradeId,
          createdById: actorId,
          version: (latest?.version ?? 0) + 1,
          required: v.required as boolean,
          content: content as unknown as Prisma.InputJsonValue,
        },
      });
      await this.audit(
        tx,
        dojoId,
        actorId,
        'exam.theory.questionnaire',
        'ExamTheoryQuestionnaire',
        row.id,
        `Cuestionario de ${grade.name}, versión ${row.version}`,
      );
      return row;
    });
  }

  async view(dojoId: string, studentId: string, actorId: string) {
    const access = await this.access(this.prisma, dojoId, studentId, actorId);
    const calls = await this.prisma.examCall.findMany({
      where: { dojoId, userId: studentId },
      orderBy: { calledAt: 'desc' },
      take: 30,
      select: {
        id: true,
        status: true,
        calledAt: true,
        theoryRequired: true,
        theoryDeadline: true,
        targetGrade: { select: { name: true } },
        theoryAssignment: {
          include: { attempts: { orderBy: { number: 'asc' } } },
        },
      },
    });
    return {
      canAnswer: access.canAnswer,
      staff: access.staff,
      calls: calls.map((call) => {
        const assignment = call.theoryAssignment;
        if (!assignment)
          return {
            id: call.id,
            status: call.status,
            calledAt: call.calledAt,
            required: call.theoryRequired,
            targetGrade: call.targetGrade?.name ?? null,
            deadline: call.theoryDeadline,
            questionnaire: null,
            attempts: [],
          };
        const content = validateTheory(assignment.snapshot);
        return {
          id: call.id,
          status: call.status,
          calledAt: call.calledAt,
          required: call.theoryRequired,
          targetGrade: call.targetGrade?.name ?? null,
          deadline: call.theoryDeadline,
          questionnaire: {
            title: content.title,
            minimumPercent: content.minimumPercent,
            maxAttempts: content.maxAttempts,
            questions:
              call.status === 'PENDING'
                ? content.questions.map(({ id, text, options }) => ({
                    id,
                    text,
                    options,
                  }))
                : [],
          },
          attempts: assignment.attempts.map((attempt) => ({
            id: attempt.id,
            number: attempt.number,
            answers: attempt.answers,
            score: attempt.score,
            passed: attempt.passed,
            supervised: attempt.supervised,
            submittedAt: attempt.submittedAt,
            updatedAt: attempt.updatedAt,
            submittedById: access.staff ? attempt.submittedById : undefined,
          })),
        };
      }),
    };
  }

  async start(
    dojoId: string,
    studentId: string,
    callId: string,
    actorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockDojo(tx, dojoId);
      await tx.$queryRaw`SELECT "id" FROM "ExamCall" WHERE "id"=${callId} AND "dojoId"=${dojoId} FOR UPDATE`;
      const access = await this.lockedAccess(tx, dojoId, studentId, actorId);
      if (!access.canAnswer)
        throw new ForbiddenException(
          'La evaluación de un menor debe abrirla su apoderado o un instructor durante una sesión supervisada',
        );
      const call = await tx.examCall.findFirst({
        where: { id: callId, dojoId, userId: studentId },
        include: {
          theoryAssignment: {
            include: { attempts: { orderBy: { number: 'asc' } } },
          },
        },
      });
      if (!call?.theoryAssignment)
        throw new NotFoundException(
          'Esta convocatoria no tiene una evaluación teórica',
        );
      this.open(call.status, call.theoryDeadline);
      await assertParticipation(tx, dojoId, [studentId]);
      const assignment = call.theoryAssignment;
      const content = validateTheory(assignment.snapshot);
      if (assignment.attempts.some((a) => a.passed))
        throw new ConflictException(
          'La evaluación de esta convocatoria ya está aprobada',
        );
      const draft = assignment.attempts.find((a) => !a.submittedAt);
      if (draft) {
        if (draft.supervised && !access.staff)
          throw new ForbiddenException(
            'El intento supervisado debe completarse con el instructor',
          );
        return { attemptId: draft.id };
      }
      if (assignment.attempts.length >= content.maxAttempts)
        throw new ConflictException(
          'Se agotaron las oportunidades de esta convocatoria',
        );
      const attempt = await tx.examTheoryAttempt.create({
        data: {
          assignmentId: assignment.id,
          number: assignment.attempts.length + 1,
          answers: {},
          startedById: actorId,
          supervised: access.staff,
        },
      });
      await this.audit(
        tx,
        dojoId,
        actorId,
        'exam.theory.started',
        'ExamTheoryAttempt',
        attempt.id,
        access.staff
          ? 'Intento de teoría supervisado'
          : 'Intento de teoría iniciado',
      );
      return { attemptId: attempt.id };
    });
  }

  async saveAttempt(
    dojoId: string,
    studentId: string,
    attemptId: string,
    actorId: string,
    body: unknown,
    submit: boolean,
  ) {
    const v = this.object(body);
    if (
      typeof v.expectedUpdatedAt !== 'string' ||
      !Number.isFinite(new Date(v.expectedUpdatedAt).getTime())
    )
      throw new BadRequestException(
        'Falta la versión del intento. Actualiza la evaluación',
      );
    return this.prisma.$transaction(async (tx) => {
      await this.lockDojo(tx, dojoId);
      const ref = await tx.examTheoryAttempt.findFirst({
        where: { id: attemptId, assignment: { dojoId, studentId } },
        select: { assignment: { select: { callId: true } } },
      });
      if (!ref) throw new NotFoundException('No encontramos este intento');
      await tx.$queryRaw`SELECT "id" FROM "ExamCall" WHERE "id"=${ref.assignment.callId} FOR UPDATE`;
      const access = await this.lockedAccess(tx, dojoId, studentId, actorId);
      if (!access.canAnswer)
        throw new ForbiddenException(
          'No tienes permiso para entregar esta evaluación',
        );
      const attempt = await tx.examTheoryAttempt.findUniqueOrThrow({
        where: { id: attemptId },
        include: { assignment: { include: { call: true } } },
      });
      if (attempt.supervised && !access.staff)
        throw new ForbiddenException(
          'El intento supervisado debe completarse con el instructor',
        );
      const content = validateTheory(attempt.assignment.snapshot);
      const answers = theoryAnswers(v.answers, content, submit);
      if (attempt.submittedAt) {
        const saved = attempt.answers as Record<string, number>;
        if (
          submit &&
          content.questions.every((q) => saved[q.id] === answers[q.id])
        )
          return {
            submitted: true,
            score: attempt.score,
            passed: attempt.passed,
          };
        throw new ConflictException('Este intento ya fue entregado');
      }
      this.open(
        attempt.assignment.call.status,
        attempt.assignment.call.theoryDeadline,
      );
      await assertParticipation(tx, dojoId, [studentId]);
      if (attempt.updatedAt.toISOString() !== v.expectedUpdatedAt)
        throw new ConflictException(
          'El intento cambió en otra sesión. Actualiza para recuperar las respuestas guardadas',
        );
      const correct = content.questions.filter(
        (q) => answers[q.id] === q.correctIndex,
      ).length;
      const score = submit
        ? Math.round((100 * correct) / content.questions.length)
        : null;
      const passed = submit
        ? correct * 100 >= content.minimumPercent * content.questions.length
        : null;
      const saved = await tx.examTheoryAttempt.update({
        where: { id: attemptId },
        data: {
          answers,
          updatedAt: new Date(
            Math.max(Date.now(), attempt.updatedAt.getTime() + 1),
          ),
          supervised: attempt.supervised || access.staff,
          ...(submit
            ? { submittedAt: new Date(), submittedById: actorId, score, passed }
            : {}),
        },
      });
      if (submit)
        await this.audit(
          tx,
          dojoId,
          actorId,
          'exam.theory.submitted',
          'ExamTheoryAttempt',
          saved.id,
          `Intento ${saved.number}: ${score}% · ${passed ? 'aprobado' : 'por reforzar'}${saved.supervised ? ' · supervisado' : ''}`,
        );
      return {
        submitted: submit,
        updatedAt: saved.updatedAt.toISOString(),
        score,
        passed,
      };
    });
  }

  private async access(
    db: Prisma.TransactionClient,
    dojoId: string,
    studentId: string,
    actorId: string,
  ) {
    const student = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      include: { user: { select: { birthDate: true, accessMode: true } } },
    });
    if (student?.role !== 'STUDENT')
      throw new ForbiddenException('El alumno no pertenece a esta escuela');
    const member = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
    });
    if (member?.role === 'PROFESSOR' || member?.role === 'INSTRUCTOR')
      return { staff: true, canAnswer: true };
    if (actorId === studentId)
      return { staff: false, canAnswer: !guardianManaged(student.user) };
    const link = await db.guardianLink.findUnique({
      where: {
        guardianId_studentId_dojoId: { guardianId: actorId, studentId, dojoId },
      },
      include: { guardian: { select: { birthDate: true } } },
    });
    if (!link || isMinor(link.guardian.birthDate))
      throw new ForbiddenException('No tienes acceso a este alumno');
    return { staff: false, canAnswer: true };
  }
  private async lockedAccess(
    tx: Prisma.TransactionClient,
    dojoId: string,
    studentId: string,
    actorId: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId" IN (${studentId},${actorId}) ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "GuardianLink" WHERE "dojoId"=${dojoId} AND "studentId"=${studentId} ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" IN (${studentId},${actorId}) ORDER BY "id" FOR SHARE`;
    return this.access(tx, dojoId, studentId, actorId);
  }
  private async professor(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${actorId} FOR SHARE`;
    const row = await tx.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
    });
    if (row?.role !== 'PROFESSOR')
      throw new ForbiddenException(
        'Solo el profesor puede cambiar esta configuración',
      );
  }
  private lockDojo(tx: Prisma.TransactionClient, dojoId: string) {
    return tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
  }
  private open(status: string, deadline: Date | null) {
    if (status !== 'PENDING')
      throw new ConflictException('Esta convocatoria ya está cerrada');
    if (deadline && deadline.getTime() < Date.now())
      throw new ConflictException(
        'Terminó el plazo para entregar esta evaluación',
      );
  }
  private object(body: unknown) {
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new BadRequestException('Datos inválidos');
    return body as Record<string, unknown>;
  }
  private audit(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
    action: string,
    entity: string,
    entityId: string,
    summary: string,
  ) {
    return tx.auditEvent.create({
      data: { dojoId, actorId, action, entity, entityId, summary },
    });
  }
}
