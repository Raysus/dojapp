import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { type TheoryQuestion, validateTheory } from './exam-theory.rules';

export type BankQuestionInput = {
  gradeId?: string | null;
  text: string;
  options: string[];
  correctIndex: number;
};
export type BankQuestionUpdate = BankQuestionInput & {
  expectedVersion: string;
};
const MAX_BANK = 2000;
const normalize = (value: string) =>
  value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');

/** The answer key is available only through teaching endpoints, never through family reads. */
@Injectable()
export class QuestionBankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  private clean(input: BankQuestionInput) {
    const question = validateTheory({
      title: 'Banco de preguntas',
      minimumPercent: 70,
      maxAttempts: 1,
      daysToComplete: 1,
      questions: [
        {
          text: input.text,
          options: input.options,
          correctIndex: input.correctIndex,
        },
      ],
    }).questions[0];
    return {
      text: question.text,
      options: question.options,
      correctIndex: question.correctIndex,
      gradeId: input.gradeId || null,
    };
  }
  private async grade(
    tx: Prisma.TransactionClient,
    dojoId: string,
    gradeId: string | null,
  ) {
    if (!gradeId) return;
    const dojo = await tx.dojo.findUniqueOrThrow({
      where: { id: dojoId },
      select: { styleId: true },
    });
    if (
      !(await tx.grade.findFirst({
        where: { id: gradeId, styleId: dojo.styleId },
        select: { id: true },
      }))
    ) {
      throw new BadRequestException(
        'El grado no corresponde al estilo de esta escuela.',
      );
    }
  }
  private async lock(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
    const member = await tx.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
    });
    if (member?.role !== 'PROFESSOR') {
      throw new ForbiddenException(
        'Solo el profesor responsable puede cambiar el banco de preguntas.',
      );
    }
  }
  private async audit(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
    id: string,
    action: string,
  ) {
    await tx.auditEvent.create({
      data: {
        dojoId,
        actorId,
        entity: 'ExamTheoryQuestionBank',
        entityId: id,
        action,
        summary:
          'Banco de preguntas actualizado; las convocatorias existentes conservan su evaluación.',
      },
    });
  }

  async list(dojoId: string, actorId: string, gradeId?: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    if (gradeId) await this.grade(this.prisma, dojoId, gradeId);
    const where: Prisma.ExamTheoryQuestionBankWhereInput = {
      dojoId,
      archivedAt: null,
      ...(gradeId ? { OR: [{ gradeId }, { gradeId: null }] } : {}),
    };
    const [questions, total] = await Promise.all([
      this.prisma.examTheoryQuestionBank.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: MAX_BANK,
      }),
      this.prisma.examTheoryQuestionBank.count({ where }),
    ]);
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    return { questions, total, limit: MAX_BANK };
  }

  async create(dojoId: string, actorId: string, input: BankQuestionInput) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const data = this.clean(input);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, actorId);
      await this.grade(tx, dojoId, data.gradeId);
      const rows = await tx.examTheoryQuestionBank.findMany({
        where: { dojoId, archivedAt: null },
        select: { text: true, gradeId: true },
      });
      if (rows.length >= MAX_BANK)
        throw new BadRequestException(
          'Archiva preguntas antiguas antes de agregar más al banco.',
        );
      if (
        rows.some(
          (row) =>
            row.gradeId === data.gradeId &&
            normalize(row.text) === normalize(data.text),
        )
      ) {
        throw new ConflictException(
          'Esta pregunta ya existe en el banco para ese grado. Puedes editarla.',
        );
      }
      const row = await tx.examTheoryQuestionBank.create({
        data: { dojoId, createdById: actorId, ...data },
      });
      await this.audit(tx, dojoId, actorId, row.id, 'THEORY_BANK_CREATED');
      return row;
    });
  }

  async importCurrent(
    dojoId: string,
    actorId: string,
    gradeId: string,
    questions: BankQuestionInput[],
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    if (
      !Array.isArray(questions) ||
      !questions.length ||
      questions.length > 100
    ) {
      throw new BadRequestException(
        'Selecciona entre 1 y 100 preguntas para guardar.',
      );
    }
    const cleaned = questions.map((question) =>
      this.clean({ ...question, gradeId }),
    );
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, actorId);
      await this.grade(tx, dojoId, gradeId);
      const existing = await tx.examTheoryQuestionBank.findMany({
        where: { dojoId, archivedAt: null },
        select: { text: true, gradeId: true },
      });
      const known = new Set(
        existing
          .filter((q) => q.gradeId === gradeId)
          .map((q) => normalize(q.text)),
      );
      const added = cleaned.filter((question) => {
        const key = normalize(question.text);
        if (known.has(key)) return false;
        known.add(key);
        return true;
      });
      if (existing.length + added.length > MAX_BANK)
        throw new BadRequestException(
          'El banco admite hasta 2.000 preguntas activas por escuela.',
        );
      if (added.length) {
        await tx.examTheoryQuestionBank.createMany({
          data: added.map((question) => ({
            dojoId,
            createdById: actorId,
            ...question,
          })),
        });
        await this.audit(tx, dojoId, actorId, dojoId, 'THEORY_BANK_IMPORTED');
      }
      return { added: added.length, skipped: cleaned.length - added.length };
    });
  }

  async update(
    dojoId: string,
    actorId: string,
    id: string,
    input: BankQuestionUpdate,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const data = this.clean(input);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, actorId);
      await this.grade(tx, dojoId, data.gradeId);
      const row = await tx.examTheoryQuestionBank.findFirst({
        where: { id, dojoId, archivedAt: null },
      });
      if (!row)
        throw new NotFoundException(
          'La pregunta ya no está disponible en esta escuela.',
        );
      if (row.version !== input.expectedVersion)
        throw new ConflictException(
          'La pregunta cambió. Actualiza el banco antes de guardar.',
        );
      const others = await tx.examTheoryQuestionBank.findMany({
        where: {
          dojoId,
          gradeId: data.gradeId,
          archivedAt: null,
          id: { not: id },
        },
        select: { text: true },
      });
      if (
        others.some((other) => normalize(other.text) === normalize(data.text))
      )
        throw new ConflictException(
          'Otra pregunta del banco ya tiene ese texto para este grado.',
        );
      const result = await tx.examTheoryQuestionBank.updateMany({
        where: { id, dojoId, version: input.expectedVersion, archivedAt: null },
        data: { ...data, version: randomUUID() },
      });
      if (result.count !== 1)
        throw new ConflictException(
          'La pregunta cambió. Actualiza el banco antes de guardar.',
        );
      await this.audit(tx, dojoId, actorId, id, 'THEORY_BANK_UPDATED');
      return tx.examTheoryQuestionBank.findUniqueOrThrow({ where: { id } });
    });
  }

  async archive(
    dojoId: string,
    actorId: string,
    id: string,
    expectedVersion: string,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, actorId);
      const result = await tx.examTheoryQuestionBank.updateMany({
        where: { id, dojoId, version: expectedVersion, archivedAt: null },
        data: { archivedAt: new Date(), version: randomUUID() },
      });
      if (result.count !== 1)
        throw new ConflictException(
          'La pregunta cambió o ya fue archivada. Actualiza el banco.',
        );
      await this.audit(tx, dojoId, actorId, id, 'THEORY_BANK_ARCHIVED');
      return { ok: true };
    });
  }

  async sample(
    dojoId: string,
    actorId: string,
    gradeId: string,
    count: number,
  ) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    if (!Number.isInteger(count) || count < 1 || count > 100)
      throw new BadRequestException('Elige entre 1 y 100 preguntas.');
    await this.grade(this.prisma, dojoId, gradeId);
    const rows = await this.prisma.examTheoryQuestionBank.findMany({
      where: { dojoId, archivedAt: null, OR: [{ gradeId }, { gradeId: null }] },
      orderBy: { id: 'asc' },
      take: MAX_BANK,
    });
    // A shared and a grade-specific copy of the same text must not repeat in a sample.
    const unique = [
      ...new Map(rows.map((row) => [normalize(row.text), row])).values(),
    ];
    if (unique.length < count)
      throw new BadRequestException(
        `Hay ${unique.length} preguntas distintas disponibles para este grado. Agrega más o reduce la cantidad.`,
      );
    for (let index = unique.length - 1; index > 0; index--) {
      const chosen = randomInt(index + 1);
      [unique[index], unique[chosen]] = [unique[chosen], unique[index]];
    }
    const questions: TheoryQuestion[] = unique.slice(0, count).map((row) => ({
      id: randomUUID(),
      text: row.text,
      options: [...(row.options as string[])],
      correctIndex: row.correctIndex,
    }));
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    return { questions };
  }
}
