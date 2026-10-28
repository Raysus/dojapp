import { matching } from '../../test/matchers';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import {
  CONSENT_VERSION,
  REQUIRED_CONSENTS,
} from '../consents/consents.catalog';
import { ExamTheoryService } from './exam-theory.service';
const query = <T>() => jest.fn<Promise<unknown>, [T]>();
const rows = <T>() => jest.fn<Promise<unknown[]>, [T]>();
const NOW = new Date('2026-10-26T12:00:00Z');
const question = '10000000-0000-4000-8000-000000000001';
const content = {
  title: 'Teoría',
  minimumPercent: 70,
  maxAttempts: 2,
  daysToComplete: 7,
  questions: [
    {
      id: question,
      text: 'Antes de entrenar',
      options: ['Saludar', 'Salir'],
      correctIndex: 0,
    },
  ],
};
function setup() {
  const db = {
    $queryRaw: jest.fn<Promise<{ id: string }[]>, unknown[]>(),
    $transaction: jest.fn<
      Promise<unknown>,
      [(tx: Prisma.TransactionClient) => Promise<unknown>]
    >(),
    dojo: {
      findUniqueOrThrow: query<Prisma.DojoFindUniqueOrThrowArgs>(),
      update: query<Prisma.DojoUpdateArgs>(),
    },
    dojoMembership: {
      findUnique: query<Prisma.DojoMembershipFindUniqueArgs>(),
    },
    guardianLink: { findUnique: query<Prisma.GuardianLinkFindUniqueArgs>() },
    grade: {
      findMany: rows<Prisma.GradeFindManyArgs>(),
      findFirst: query<Prisma.GradeFindFirstArgs>(),
    },
    examTheoryQuestionnaire: {
      findMany: rows<Prisma.ExamTheoryQuestionnaireFindManyArgs>(),
      findFirst: query<Prisma.ExamTheoryQuestionnaireFindFirstArgs>(),
      create: query<Prisma.ExamTheoryQuestionnaireCreateArgs>(),
    },
    examCall: {
      findMany: rows<Prisma.ExamCallFindManyArgs>(),
      findFirst: query<Prisma.ExamCallFindFirstArgs>(),
    },
    examTheoryAttempt: {
      findMany: rows<Prisma.ExamTheoryAttemptFindManyArgs>(),
      create: query<Prisma.ExamTheoryAttemptCreateArgs>(),
      findFirst: query<Prisma.ExamTheoryAttemptFindFirstArgs>(),
      findUniqueOrThrow: query<Prisma.ExamTheoryAttemptFindUniqueOrThrowArgs>(),
      update: query<Prisma.ExamTheoryAttemptUpdateArgs>(),
    },
    consentRecord: { findMany: rows<Prisma.ConsentRecordFindManyArgs>() },
    auditEvent: { create: query<Prisma.AuditEventCreateArgs>() },
  };
  db.$transaction.mockImplementation((fn) =>
    fn(db as unknown as Prisma.TransactionClient),
  );
  db.$queryRaw.mockResolvedValue([{ id: 'member' }]);
  db.dojoMembership.findUnique.mockImplementation(({ where }) =>
    Promise.resolve(
      where.userId_dojoId?.userId === 'teacher'
        ? { role: 'PROFESSOR' }
        : where.userId_dojoId?.userId === 'student'
          ? {
              role: 'STUDENT',
              user: {
                birthDate: new Date('1990-01-01'),
                accessMode: 'INDEPENDENT',
              },
            }
          : null,
    ),
  );
  db.guardianLink.findUnique.mockResolvedValue(null);
  db.dojo.findUniqueOrThrow.mockResolvedValue({
    examTheoryEnabled: true,
    styleId: 'style',
  });
  db.grade.findMany.mockResolvedValue([
    { id: 'grade', name: 'Amarillo' },
    { id: 'other', name: 'Verde' },
  ]);
  db.grade.findFirst.mockResolvedValue({ id: 'grade', name: 'Amarillo' });
  db.examTheoryQuestionnaire.findMany.mockResolvedValue([
    { gradeId: 'grade', version: 2 },
    { gradeId: 'grade', version: 1 },
  ]);
  db.examTheoryQuestionnaire.findFirst.mockResolvedValue(null);
  db.examTheoryQuestionnaire.create.mockResolvedValue({
    id: 'questionnaire',
    version: 1,
  });
  const assignment = {
    id: 'assignment',
    snapshot: structuredClone(content),
    attempts: [] as unknown[],
  };
  const call = {
    id: 'call',
    status: 'PENDING',
    theoryRequired: true,
    theoryDeadline: new Date(NOW.getTime() + 86400000),
    calledAt: NOW,
    targetGrade: { name: 'Amarillo' },
    theoryAssignment: assignment,
  };
  const attempt = {
    id: 'attempt',
    number: 1,
    answers: {},
    score: null,
    passed: null,
    supervised: false,
    submittedAt: null,
    updatedAt: NOW,
    assignment: { snapshot: structuredClone(content), call },
  };
  db.examCall.findFirst.mockResolvedValue(call);
  db.examCall.findMany.mockResolvedValue([call]);
  db.examTheoryAttempt.create.mockResolvedValue({ id: 'attempt' });
  db.examTheoryAttempt.findFirst.mockResolvedValue({
    assignment: { callId: 'call' },
  });
  db.examTheoryAttempt.findUniqueOrThrow.mockResolvedValue(attempt);
  db.examTheoryAttempt.update.mockResolvedValue({
    id: 'attempt',
    number: 1,
    updatedAt: new Date(NOW.getTime() + 1),
    supervised: false,
  });
  db.consentRecord.findMany.mockResolvedValue(
    REQUIRED_CONSENTS.map((kind) => ({
      id: kind,
      userId: 'student',
      kind,
      version: CONSENT_VERSION,
      granted: true,
      source: 'SELF',
      createdAt: NOW,
    })),
  );
  const authz = {
    assertInstructorInDojo: jest
      .fn<Promise<void>, [string, string]>()
      .mockResolvedValue(undefined),
    assertProfessorInDojo: jest
      .fn<Promise<void>, [string, string]>()
      .mockResolvedValue(undefined),
  };
  const service = new ExamTheoryService(
    db as unknown as PrismaService,
    authz as unknown as AuthorizationService,
  );
  return { db, authz, service, call, assignment, attempt };
}
describe('theory service: permissions, snapshots and explicit submissions', () => {
  let f: ReturnType<typeof setup>;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
    f = setup();
  });
  afterEach(() => jest.useRealTimers());
  it('returns the latest questionnaire per grade after verifying school access', async () => {
    expect(await f.service.settings('dojo', 'teacher')).toMatchObject({
      enabled: true,
      grades: [
        { id: 'grade', questionnaire: { version: 2 } },
        { id: 'other', questionnaire: null },
      ],
    });
    expect(f.authz.assertInstructorInDojo).toHaveBeenCalledWith(
      'teacher',
      'dojo',
    );
  });
  it('checks access before disclosing settings', async () => {
    f.authz.assertInstructorInDojo.mockRejectedValue(new ForbiddenException());
    await expect(f.service.settings('dojo', 'outsider')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(f.db.dojo.findUniqueOrThrow).not.toHaveBeenCalled();
  });
  it('allows professor changes with an audit and rejects invalid booleans', async () => {
    expect(
      await f.service.saveSettings('dojo', 'teacher', { enabled: false }),
    ).toEqual({ enabled: false });
    expect(f.db.auditEvent.create).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({ action: 'exam.theory.settings' }),
      }),
    );
    await expect(
      f.service.saveSettings('dojo', 'teacher', { enabled: 'false' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it.each([null, [], false])(
    'rejects invalid request objects (%s)',
    async (body) => {
      await expect(
        f.service.saveSettings('dojo', 'teacher', body),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
  it('rechecks the professor membership inside the transaction', async () => {
    f.db.dojoMembership.findUnique.mockResolvedValue({ role: 'INSTRUCTOR' });
    await expect(
      f.service.saveSettings('dojo', 'teacher', { enabled: true }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.db.dojo.update).not.toHaveBeenCalled();
  });
  it('versions questionnaire snapshots without overwriting the previous version', async () => {
    f.db.examTheoryQuestionnaire.findFirst.mockResolvedValue({ version: 2 });
    await f.service.saveQuestionnaire('dojo', 'grade', 'teacher', {
      required: true,
      expectedVersion: 2,
      content,
    });
    expect(f.db.examTheoryQuestionnaire.create).toHaveBeenCalledWith({
      data: matching.objectContaining({ version: 3, content, required: true }),
    });
  });
  it('rejects invalid required flags, versions, foreign grades and conflicts', async () => {
    await expect(
      f.service.saveQuestionnaire('dojo', 'grade', 'teacher', {
        required: 1,
        expectedVersion: null,
        content,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      f.service.saveQuestionnaire('dojo', 'grade', 'teacher', {
        required: true,
        content,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.db.grade.findFirst.mockResolvedValueOnce(null);
    await expect(
      f.service.saveQuestionnaire('dojo', 'grade', 'teacher', {
        required: true,
        expectedVersion: null,
        content,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.db.examTheoryQuestionnaire.findFirst.mockResolvedValue({ version: 2 });
    await expect(
      f.service.saveQuestionnaire('dojo', 'grade', 'teacher', {
        required: true,
        expectedVersion: 1,
        content,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(f.db.examTheoryQuestionnaire.create).not.toHaveBeenCalled();
  });
  it('never exposes answer keys, snapshots or submitter identity to families', async () => {
    f.assignment.attempts = [
      { ...f.attempt, submittedById: 'private-teacher' },
    ];
    const value = await f.service.view('dojo', 'student', 'student');
    const serialized = JSON.stringify(value);
    expect(value.canAnswer).toBe(true);
    expect(serialized).not.toContain('correctIndex');
    expect(serialized).not.toContain('snapshot');
    expect(serialized).not.toContain('private-teacher');
  });
  it('supports closed calls and calls without a questionnaire without exposing old questions', async () => {
    f.db.examCall.findMany.mockResolvedValue([
      { ...f.call, status: 'PASSED' },
      { ...f.call, id: 'empty', theoryAssignment: null, targetGrade: null },
    ]);
    const value = await f.service.view('dojo', 'student', 'teacher');
    expect(value.staff).toBe(true);
    expect(value.calls[0].questionnaire?.questions).toEqual([]);
    expect(value.calls[1]).toMatchObject({
      questionnaire: null,
      attempts: [],
      targetGrade: null,
    });
  });
  it('lets minors view but requires their adult guardian to start', async () => {
    f.db.dojoMembership.findUnique.mockResolvedValue({
      role: 'STUDENT',
      user: { birthDate: new Date('2018-01-01'), accessMode: 'MANAGED' },
    });
    expect((await f.service.view('dojo', 'student', 'student')).canAnswer).toBe(
      false,
    );
    await expect(
      f.service.start('dojo', 'student', 'call', 'student'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    f.db.guardianLink.findUnique.mockResolvedValue({
      guardian: { birthDate: new Date('1990-01-01') },
    });
    expect(
      await f.service.start('dojo', 'student', 'call', 'guardian'),
    ).toEqual({ attemptId: 'attempt' });
  });
  it('rejects unrelated accounts, missing membership and minor guardians', async () => {
    await expect(
      f.service.view('dojo', 'student', 'outsider'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    f.db.guardianLink.findUnique.mockResolvedValue({
      guardian: { birthDate: new Date('2015-01-01') },
    });
    await expect(
      f.service.view('dojo', 'student', 'guardian'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    f.db.dojoMembership.findUnique.mockResolvedValue(null);
    await expect(
      f.service.view('dojo', 'student', 'student'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('starts once, reuses an open attempt, and marks teacher starts as supervised', async () => {
    await f.service.start('dojo', 'student', 'call', 'teacher');
    expect(f.db.examTheoryAttempt.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        supervised: true,
        startedById: 'teacher',
        number: 1,
      }),
    });
    f.assignment.attempts = [
      { id: 'existing', submittedAt: null, supervised: false },
    ];
    expect(await f.service.start('dojo', 'student', 'call', 'student')).toEqual(
      { attemptId: 'existing' },
    );
    expect(f.db.examTheoryAttempt.create).toHaveBeenCalledTimes(1);
  });
  it('enforces attempt limits, prior passes and supervised ownership', async () => {
    f.assignment.attempts = [{ passed: true }];
    await expect(
      f.service.start('dojo', 'student', 'call', 'student'),
    ).rejects.toBeInstanceOf(ConflictException);
    f.assignment.attempts = [{ submittedAt: null, supervised: true }];
    await expect(
      f.service.start('dojo', 'student', 'call', 'student'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    f.assignment.attempts = [{ submittedAt: NOW }, { submittedAt: NOW }];
    await expect(
      f.service.start('dojo', 'student', 'call', 'student'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('blocks missing assignments, closed calls, expired deadlines and withdrawn consents', async () => {
    f.db.examCall.findFirst.mockResolvedValueOnce(null);
    await expect(
      f.service.start('dojo', 'student', 'call', 'student'),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.call.status = 'CANCELLED';
    await expect(
      f.service.start('dojo', 'student', 'call', 'student'),
    ).rejects.toBeInstanceOf(ConflictException);
    f.call.status = 'PENDING';
    f.call.theoryDeadline = new Date(NOW.getTime() - 1);
    await expect(
      f.service.start('dojo', 'student', 'call', 'student'),
    ).rejects.toBeInstanceOf(ConflictException);
    f.call.theoryDeadline = new Date(NOW.getTime() + 1000);
    f.db.consentRecord.findMany.mockResolvedValue([]);
    await expect(
      f.service.start('dojo', 'student', 'call', 'student'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  const body = (answers: Record<string, number> = {}) => ({
    answers,
    expectedUpdatedAt: NOW.toISOString(),
  });
  it('saves partial answers without scoring or submitting, with a monotonic version', async () => {
    const result = await f.service.saveAttempt(
      'dojo',
      'student',
      'attempt',
      'student',
      body(),
      false,
    );
    expect(result).toMatchObject({
      submitted: false,
      score: null,
      passed: null,
      updatedAt: new Date(NOW.getTime() + 1).toISOString(),
    });
    expect(f.db.examTheoryAttempt.update).toHaveBeenCalledWith({
      where: { id: 'attempt' },
      data: matching.objectContaining({
        answers: {},
        updatedAt: new Date(NOW.getTime() + 1),
        supervised: false,
      }),
    });
    expect(f.db.auditEvent.create).not.toHaveBeenCalled();
  });
  it('scores an explicit submission and audits it, but never promotes the student', async () => {
    expect(
      await f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        body({ [question]: 0 }),
        true,
      ),
    ).toMatchObject({ submitted: true, score: 100, passed: true });
    expect(f.db.examTheoryAttempt.update).toHaveBeenCalledWith({
      where: { id: 'attempt' },
      data: matching.objectContaining({
        submittedById: 'student',
        submittedAt: NOW,
      }),
    });
    expect(f.db.auditEvent.create).toHaveBeenCalledTimes(1);
  });
  it('does not round a failing score up to the approval threshold', async () => {
    const questions = [0, 1, 2].map((i) => ({
      ...content.questions[0],
      id: `10000000-0000-4000-8000-00000000000${i + 1}`,
    }));
    f.attempt.assignment.snapshot = {
      ...content,
      minimumPercent: 67,
      questions,
    };
    expect(
      await f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        body(
          Object.fromEntries(questions.map((q, i) => [q.id, i === 2 ? 1 : 0])),
        ),
        true,
      ),
    ).toMatchObject({ score: 67, passed: false });
  });
  it('rejects stale versions, incomplete submissions and invalid question ids without writing', async () => {
    await expect(
      f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        { ...body(), expectedUpdatedAt: new Date(0).toISOString() },
        false,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        body(),
        true,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        body({ other: 0 }),
        false,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.db.examTheoryAttempt.update).not.toHaveBeenCalled();
  });
  it('is idempotent only for the identical final answers', async () => {
    f.db.examTheoryAttempt.findUniqueOrThrow.mockResolvedValue({
      ...f.attempt,
      submittedAt: NOW,
      answers: { [question]: 0 },
      score: 100,
      passed: true,
    });
    expect(
      await f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        body({ [question]: 0 }),
        true,
      ),
    ).toEqual({ submitted: true, score: 100, passed: true });
    await expect(
      f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        body({ [question]: 1 }),
        true,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(f.db.examTheoryAttempt.update).not.toHaveBeenCalled();
  });
  it('rejects invalid versions, foreign attempts and attempts reserved to staff', async () => {
    await expect(
      f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        { answers: {} },
        false,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.db.examTheoryAttempt.findFirst.mockResolvedValueOnce(null);
    await expect(
      f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        body(),
        false,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    f.attempt.supervised = true;
    await expect(
      f.service.saveAttempt(
        'dojo',
        'student',
        'attempt',
        'student',
        body(),
        false,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('theory reinforcement report', () => {
  it('uses each stored option key, counts only selected questions and omits identities', async () => {
    const { db, service } = setup();
    const snapshot = {
      ...content,
      questionnaireId: 'questionnaire',
      version: 3,
    };
    db.examTheoryAttempt.findMany.mockResolvedValue([
      {
        answers: { [question]: 0 },
        assignment: { snapshot, call: { targetGrade: { name: 'Amarillo' } } },
      },
      {
        answers: { [question]: 0 },
        assignment: {
          snapshot: {
            ...snapshot,
            questions: [
              {
                ...content.questions[0],
                options: ['Salir', 'Saludar'],
                correctIndex: 1,
              },
            ],
          },
          call: { targetGrade: { name: 'Amarillo' } },
        },
      },
      {
        answers: {},
        assignment: { snapshot: null, call: { targetGrade: null } },
      },
    ]);
    const result = await service.insights(
      'school',
      'teacher',
      '2026-10-01',
      '2026-10-28',
      'grade',
    );
    expect(result.skipped).toBe(1);
    expect(result.attempts).toBe(3);
    expect(result.questions[0]).toMatchObject({
      answered: 2,
      correct: 1,
      incorrect: 1,
      correctPercent: 50,
      version: 3,
    });
    expect(db.examTheoryAttempt.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({
          number: 1,
          assignment: { dojoId: 'school', call: { targetGradeId: 'grade' } },
        }),
      }),
    );
  });
  it('handles legacy snapshots and empty results', async () => {
    const { db, service } = setup();
    db.examTheoryAttempt.findMany.mockResolvedValue([
      {
        answers: { [question]: 0 },
        assignment: { snapshot: content, call: { targetGrade: null } },
      },
    ]);
    expect(
      (await service.insights('school', 'teacher', '2026-10-01', '2026-10-28'))
        .questions[0],
    ).toMatchObject({ grade: 'Sin grado', version: 0, correctPercent: 100 });
    db.examTheoryAttempt.findMany.mockResolvedValue([]);
    expect(
      (await service.insights('school', 'teacher', '2026-10-01', '2026-10-28'))
        .questions,
    ).toEqual([]);
  });
  it('rejects invalid, reversed, excessive or oversized reporting windows', async () => {
    const { db, service } = setup();
    for (const dates of [
      ['bad', '2026-10-01'],
      ['2026-02-30', '2026-10-01'],
      ['2026-10-28', '2026-10-01'],
      ['2024-01-01', '2026-10-01'],
    ])
      await expect(
        service.insights('school', 'teacher', dates[0], dates[1]),
      ).rejects.toBeInstanceOf(BadRequestException);
    db.examTheoryAttempt.findMany.mockResolvedValue(
      Array.from({ length: 5001 }, () => ({})),
    );
    await expect(
      service.insights('school', 'teacher', '2026-10-01', '2026-10-28'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
