import { matching } from '../../test/matchers';
import { CONSENT_KINDS, CONSENT_VERSIONS } from '../consents/consents.catalog';
import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ExamCallStatus } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { GradeProgressionService } from '../grades/grade-progression.service';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { ExamCallsService } from './exam-calls.service';

describe('ExamCallsService', () => {
  let service: ExamCallsService;
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    consentRecord: { findMany: jest.fn() },
    examCall: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      aggregate: jest.fn(),
    },
    grade: { findUnique: jest.fn(), findFirst: jest.fn() },
    studentGrade: { findMany: jest.fn(), findUnique: jest.fn() },
    dojo: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const grades = { setCurrentGrade: jest.fn(), listHistory: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (fn: (client: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.dojo.findUniqueOrThrow.mockResolvedValue({
      styleId: 'style-1',
      examRubrics: null,
    });
    prisma.auditEvent.create.mockResolvedValue({});
    prisma.$queryRaw.mockResolvedValue([{ id: 'membership' }]);
    prisma.consentRecord.findMany.mockImplementation(
      ({ where }: { where: { userId: string } }) =>
        Promise.resolve(
          CONSENT_KINDS.map((kind) => ({
            userId: where.userId,
            kind,
            granted: true,
            version: CONSENT_VERSIONS[kind],
            source: 'SELF',
            signerName: null,
            signerIsGuardian: false,
            createdAt: new Date(),
          })),
        ),
    );
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ExamCallsService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: AuthorizationService,
          useValue: {
            assertInstructorInDojo: jest.fn(),
            assertStudentInDojo: jest.fn(),
          },
        },
        { provide: GradeProgressionService, useValue: grades },
        { provide: PushService, useValue: { notifyExamCalled: jest.fn() } },
      ],
    }).compile();

    service = module.get(ExamCallsService);
  });

  it('promotes and marks the pending call as passed', async () => {
    prisma.examCall.findFirst.mockResolvedValue({
      id: 'call-1',
      targetGradeId: 'grade-2',
      notes: null,
    });
    prisma.examCall.update.mockResolvedValue({
      id: 'call-1',
      status: ExamCallStatus.PASSED,
    });
    prisma.examCall.aggregate.mockResolvedValue({
      _max: { certificateNumber: null },
    });

    await service.resolveResult('dojo-1', 'student-1', 'prof-1', 'PASSED');

    expect(grades.setCurrentGrade).toHaveBeenCalledWith(
      {
        userId: 'student-1',
        dojoId: 'dojo-1',
        toGradeId: 'grade-2',
        promotedById: 'prof-1',
        examCallId: 'call-1',
        notes: 'Aprobado en examen',
      },
      prisma,
    );
    expect(prisma.examCall.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({ status: ExamCallStatus.PASSED }),
      }),
    );
  });

  it('does not change grade when the exam is failed', async () => {
    prisma.examCall.findFirst.mockResolvedValue({
      id: 'call-1',
      targetGradeId: 'grade-2',
      notes: null,
    });
    prisma.examCall.update.mockResolvedValue({
      id: 'call-1',
      status: ExamCallStatus.FAILED,
    });

    await service.resolveResult('dojo-1', 'student-1', 'prof-1', 'FAILED');

    expect(grades.setCurrentGrade).not.toHaveBeenCalled();
    expect(prisma.examCall.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({ status: ExamCallStatus.FAILED }),
      }),
    );
  });

  it('stores the rubric and issues the next diploma folio of the school', async () => {
    prisma.examCall.findFirst.mockResolvedValue({
      id: 'call-1',
      targetGradeId: 'grade-2',
      notes: null,
    });
    prisma.examCall.aggregate.mockResolvedValue({
      _max: { certificateNumber: 41 },
    });
    prisma.examCall.update.mockResolvedValue({ id: 'call-1' });

    await service.resolveResult('dojo-1', 'student-1', 'prof-1', 'PASSED', {
      scores: { kihon: 6, kata: 5.5, kumite: 5, attitude: 7 },
      notes: 'Muy buen kata',
    });

    expect(prisma.examCall.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          scores: { kihon: 6, kata: 5.5, kumite: 5, attitude: 7 },
          finalScore: 5.9,
          notes: 'Muy buen kata',
          certificateNumber: 42,
          certificateCode: matching.stringMatching(/^[A-Z2-9]{10}$/),
        }),
      }),
    );
  });

  it('retries the folio when another exam took it first', async () => {
    const { Prisma } =
      jest.requireActual<typeof import('@prisma/client')>('@prisma/client');
    prisma.examCall.findFirst.mockResolvedValue({
      id: 'call-1',
      targetGradeId: 'grade-2',
      notes: null,
    });
    prisma.examCall.aggregate
      .mockResolvedValueOnce({ _max: { certificateNumber: 1 } })
      .mockResolvedValueOnce({ _max: { certificateNumber: 2 } });
    prisma.examCall.update
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'x',
        }),
      )
      .mockResolvedValueOnce({ id: 'call-1' });

    await service.resolveResult('dojo-1', 'student-1', 'prof-1', 'PASSED');

    expect(prisma.examCall.update).toHaveBeenLastCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({ certificateNumber: 3 }),
      }),
    );
  });

  it('does not issue a diploma when the exam is deferred', async () => {
    prisma.examCall.findFirst.mockResolvedValue({
      id: 'call-1',
      targetGradeId: 'grade-2',
      notes: null,
    });
    prisma.examCall.update.mockResolvedValue({ id: 'call-1' });

    await service.resolveResult('dojo-1', 'student-1', 'prof-1', 'DEFERRED', {
      scores: { kata: 3.5 },
    });

    expect(prisma.examCall.aggregate).not.toHaveBeenCalled();
    const call = (prisma.examCall.update.mock.calls as unknown[][])[0][0] as {
      data: { certificateCode?: string };
    };
    expect(call.data).toMatchObject({
      status: ExamCallStatus.DEFERRED,
      finalScore: 3.5,
    });
    expect(call.data.certificateCode).toBeUndefined();
  });

  it('verifies a diploma publicly with only what is printed on it', async () => {
    prisma.examCall.findUnique.mockResolvedValue({
      status: ExamCallStatus.PASSED,
      certificateNumber: 42,
      certificateCode: 'ABCDEFGH23',
      resolvedAt: new Date('2026-09-29T12:00:00.000Z'),
      user: { name: 'Ana Pérez' },
      targetGrade: { name: '5° kyu' },
      resolvedBy: { name: 'Sensei Raúl' },
      dojo: { name: 'Shodan', style: { name: 'Shotokan' }, organization: null },
    });

    const cert = await service.getCertificate(' abcdefgh23 ');

    expect(prisma.examCall.findUnique).toHaveBeenCalledWith(
      matching.objectContaining({ where: { certificateCode: 'ABCDEFGH23' } }),
    );
    expect(cert).toEqual({
      code: 'ABCDEFGH23',
      number: 42,
      studentName: 'Ana Pérez',
      grade: '5° kyu',
      dojoName: 'Shodan',
      styleName: 'Shotokan',
      organizationName: null,
      issuedAt: '2026-09-29T12:00:00.000Z',
      signedBy: 'Sensei Raúl',
    });
  });

  it('does not verify unknown codes', async () => {
    prisma.examCall.findUnique.mockResolvedValue(null);
    await expect(service.getCertificate('NOPE')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects resolve when there is no pending call', async () => {
    prisma.examCall.findFirst.mockResolvedValue(null);
    await expect(
      service.resolveResult('dojo-1', 'student-1', 'prof-1', 'PASSED'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
