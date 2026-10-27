import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { matching } from '../../test/matchers';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { QuestionBankService } from './question-bank.service';

describe('private reusable theory question bank', () => {
  const db = {
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
    dojo: { findUniqueOrThrow: jest.fn() },
    grade: { findFirst: jest.fn() },
    dojoMembership: { findUnique: jest.fn() },
    examTheoryQuestionBank: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      createMany: jest.fn(),
      findFirst: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      updateMany: jest.fn(),
    },
    auditEvent: { create: jest.fn() },
  };
  const authz = {
    assertProfessorInDojo: jest.fn(),
    assertInstructorInDojo: jest.fn(),
  };
  const version = 'ce3a8ae6-b548-4718-bef1-3b20f0f631c1';
  const input = {
    gradeId: 'grade',
    text: '  ¿Qué corresponde antes de entrenar?  ',
    options: [' Saludar ', ' Salir '],
    correctIndex: 0,
  };
  const question = (id = 'q1', text = input.text.trim()) => ({
    id,
    dojoId: 'school',
    gradeId: 'grade',
    text,
    options: ['Saludar', 'Salir'],
    correctIndex: 0,
    version,
    archivedAt: null,
    createdById: 'teacher',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  let service: QuestionBankService;
  beforeEach(() => {
    jest.resetAllMocks();
    db.$transaction.mockImplementation(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(db as unknown as Prisma.TransactionClient),
    );
    db.dojo.findUniqueOrThrow.mockResolvedValue({ styleId: 'style' });
    db.grade.findFirst.mockResolvedValue({ id: 'grade' });
    db.dojoMembership.findUnique.mockResolvedValue({ role: 'PROFESSOR' });
    db.examTheoryQuestionBank.findMany.mockResolvedValue([]);
    db.examTheoryQuestionBank.count.mockResolvedValue(0);
    db.examTheoryQuestionBank.create.mockResolvedValue(question());
    db.examTheoryQuestionBank.findFirst.mockResolvedValue(question());
    db.examTheoryQuestionBank.findUniqueOrThrow.mockResolvedValue(question());
    db.examTheoryQuestionBank.updateMany.mockResolvedValue({ count: 1 });
    service = new QuestionBankService(
      db as unknown as PrismaService,
      authz as unknown as AuthorizationService,
    );
  });
  it('requires current teaching access before exposing any answer key', async () => {
    authz.assertInstructorInDojo.mockRejectedValue(new ForbiddenException());
    await expect(
      service.list('school', 'outsider', 'grade'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.examTheoryQuestionBank.findMany).not.toHaveBeenCalled();
  });
  it('lists grade-specific and common active questions and repeats access checks', async () => {
    db.examTheoryQuestionBank.findMany.mockResolvedValue([question()]);
    const result = await service.list('school', 'instructor', 'grade');
    expect(result.questions[0].correctIndex).toBe(0);
    expect(authz.assertInstructorInDojo).toHaveBeenCalledTimes(2);
    expect(db.examTheoryQuestionBank.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: {
          dojoId: 'school',
          archivedAt: null,
          OR: [{ gradeId: 'grade' }, { gradeId: null }],
        },
        take: 2000,
      }),
    );
  });
  it('creates a normalized reusable question under the school lock', async () => {
    await service.create('school', 'teacher', input);
    expect(db.examTheoryQuestionBank.create).toHaveBeenCalledWith({
      data: {
        dojoId: 'school',
        createdById: 'teacher',
        gradeId: 'grade',
        text: input.text.trim(),
        options: ['Saludar', 'Salir'],
        correctIndex: 0,
      },
    });
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(db.auditEvent.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        action: 'THEORY_BANK_CREATED',
        actorId: 'teacher',
      }),
    });
  });
  it.each([
    { text: '' },
    { options: ['Una'] },
    { options: ['Una', ' una '] },
    { correctIndex: 2 },
    { options: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] },
  ])(
    'rejects invalid question content %j before persistence',
    async (patch) => {
      await expect(
        service.create('school', 'teacher', { ...input, ...patch }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(db.examTheoryQuestionBank.create).not.toHaveBeenCalled();
    },
  );
  it('does not accept a grade from another school style', async () => {
    db.grade.findFirst.mockResolvedValue(null);
    await expect(
      service.create('school', 'teacher', input),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.examTheoryQuestionBank.create).not.toHaveBeenCalled();
  });
  it('prevents duplicates despite capitalization and repeated whitespace', async () => {
    db.examTheoryQuestionBank.findMany.mockResolvedValue([
      question('existing', '¿QUÉ  CORRESPONDE ANTES DE ENTRENAR?'),
    ]);
    await expect(
      service.create('school', 'teacher', input),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('imports current questions atomically and skips existing or repeated texts', async () => {
    db.examTheoryQuestionBank.findMany.mockResolvedValue([question()]);
    const other = { ...input, text: '¿Cómo se inicia una clase?' };
    await expect(
      service.importCurrent('school', 'teacher', 'grade', [
        input,
        other,
        other,
      ]),
    ).resolves.toEqual({ added: 1, skipped: 2 });
    expect(db.examTheoryQuestionBank.createMany).toHaveBeenCalledWith({
      data: [matching.objectContaining({ text: other.text, gradeId: 'grade' })],
    });
  });
  it('does not partially import if one selected question is invalid', async () => {
    await expect(
      service.importCurrent('school', 'teacher', 'grade', [
        input,
        { ...input, options: [] },
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.examTheoryQuestionBank.createMany).not.toHaveBeenCalled();
  });
  it('rejects imports that exceed the school bank limit', async () => {
    db.examTheoryQuestionBank.findMany.mockResolvedValue(
      Array.from({ length: 2000 }, (_, i) =>
        question(`q-${i}`, `Pregunta ${i}`),
      ),
    );
    await expect(
      service.importCurrent('school', 'teacher', 'grade', [input]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.examTheoryQuestionBank.createMany).not.toHaveBeenCalled();
  });
  it('requires responsible professor access inside the write transaction', async () => {
    db.dojoMembership.findUnique.mockResolvedValue({ role: 'INSTRUCTOR' });
    await expect(
      service.create('school', 'teacher', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.examTheoryQuestionBank.create).not.toHaveBeenCalled();
  });
  it('rejects stale versions without overwriting an edited question', async () => {
    await expect(
      service.update('school', 'teacher', 'q1', {
        ...input,
        expectedVersion: 'old',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.examTheoryQuestionBank.updateMany).not.toHaveBeenCalled();
  });
  it('does not edit a question outside the requested school', async () => {
    db.examTheoryQuestionBank.findFirst.mockResolvedValue(null);
    await expect(
      service.update('other', 'teacher', 'q1', {
        ...input,
        expectedVersion: version,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(db.examTheoryQuestionBank.findFirst).toHaveBeenCalledWith({
      where: { id: 'q1', dojoId: 'other', archivedAt: null },
    });
  });
  it('changes the version conditionally and archives without changing previous questionnaires', async () => {
    await service.update('school', 'teacher', 'q1', {
      ...input,
      expectedVersion: version,
    });
    expect(db.examTheoryQuestionBank.updateMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: { id: 'q1', dojoId: 'school', version, archivedAt: null },
        data: matching.objectContaining({ version: matching.any(String) }),
      }),
    );
    await service.archive('school', 'teacher', 'q1', version);
    expect(db.examTheoryQuestionBank.updateMany).toHaveBeenLastCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({ archivedAt: matching.any(Date) }),
      }),
    );
  });
  it('detects a lost concurrent archive instead of claiming success', async () => {
    db.examTheoryQuestionBank.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.archive('school', 'teacher', 'q1', version),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('samples distinct grade questions without replacement and creates fresh snapshot identifiers', async () => {
    db.examTheoryQuestionBank.findMany.mockResolvedValue([
      question('q1', 'Pregunta A'),
      { ...question('q2', ' pregunta a '), gradeId: null },
      question('q3', 'Pregunta B'),
      question('q4', 'Pregunta C'),
    ]);
    const sample = await service.sample('school', 'teacher', 'grade', 3);
    expect(sample.questions).toHaveLength(3);
    expect(
      new Set(sample.questions.map((q) => q.text.trim().toLowerCase())).size,
    ).toBe(3);
    expect(new Set(sample.questions.map((q) => q.id)).size).toBe(3);
    expect(
      sample.questions.every((q) => !['q1', 'q2', 'q3', 'q4'].includes(q.id)),
    ).toBe(true);
    expect(db.examTheoryQuestionBank.create).not.toHaveBeenCalled();
  });
  it.each([0, 101, 1.5])('rejects sample count %s', async (count) => {
    await expect(
      service.sample('school', 'teacher', 'grade', count),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it('explains insufficient distinct questions instead of repeating them', async () => {
    db.examTheoryQuestionBank.findMany.mockResolvedValue([question()]);
    await expect(
      service.sample('school', 'teacher', 'grade', 2),
    ).rejects.toThrow('Hay 1 preguntas distintas');
  });
});
