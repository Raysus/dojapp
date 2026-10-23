import { Test, TestingModule } from '@nestjs/testing';
import { MetricsService } from './metrics.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { BillingService } from '../billing/billing.service';
import { GradeRulesService } from '../grade-rules/grade-rules.service';

describe('MetricsService', () => {
  let service: MetricsService;
  const prisma = {
    dojo: { findUnique: jest.fn() },
    dojoMembership: { findMany: jest.fn() },
    studentGrade: { findUnique: jest.fn(), findMany: jest.fn() },
    content: { findMany: jest.fn() },
    studentContent: {
      count: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    attendance: { groupBy: jest.fn(), findMany: jest.fn() },
    examCall: { findMany: jest.fn() },
  };
  const billing = { hasCapability: jest.fn() };
  const gradeRules = { evaluate: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MetricsService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: AuthorizationService,
          useValue: { assertInstructorInDojo: jest.fn() },
        },
        { provide: BillingService, useValue: billing },
        { provide: GradeRulesService, useValue: gradeRules },
      ],
    }).compile();

    service = module.get<MetricsService>(MetricsService);
  });

  function seedTwoDiligentStudents() {
    billing.hasCapability.mockResolvedValue(true);
    prisma.dojo.findUnique.mockResolvedValue({
      id: 'dojo-1',
      styleId: 'style-1',
    });
    prisma.dojoMembership.findMany.mockResolvedValue([
      { userId: 'ana', user: { id: 'ana', name: 'Ana' } },
      { userId: 'beto', user: { id: 'beto', name: 'Beto' } },
    ]);
    const grade = { id: 'g1', name: '8° kyu', order: 1 };
    prisma.studentGrade.findMany.mockResolvedValue([
      { userId: 'ana', grade },
      { userId: 'beto', grade },
    ]);
    prisma.content.findMany.mockResolvedValue([
      { id: 'c1', gradeId: 'g1', grade: { order: 1 } },
    ]);
    prisma.studentContent.findMany.mockResolvedValue([
      { userId: 'ana', contentId: 'c1', createdAt: new Date() },
      { userId: 'beto', contentId: 'c1', createdAt: new Date() },
    ]);
    const today = new Date();
    prisma.attendance.groupBy.mockResolvedValue([{ date: today, slotId: '' }]);
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 'ana', date: today, slotId: '' },
      { userId: 'beto', date: today, slotId: '' },
    ]);
    prisma.examCall.findMany.mockResolvedValue([]);
  }

  it('is not ready for exam while the school requirements are missing', async () => {
    seedTwoDiligentStudents();
    gradeRules.evaluate.mockResolvedValue(
      new Map([
        [
          'ana',
          {
            stripes: 2,
            maxStripes: 4,
            requirements: { configured: true, met: true, gaps: [] },
          },
        ],
        [
          'beto',
          {
            stripes: 0,
            maxStripes: 4,
            requirements: {
              configured: true,
              met: false,
              gaps: ['Faltan 9 clases'],
            },
          },
        ],
      ]),
    );

    const rows = await service.getDojoMetrics('prof', 'dojo-1');

    expect(rows.find((r) => r.userId === 'ana')).toMatchObject({
      readyForExam: true,
      stripes: 2,
      maxStripes: 4,
      requirementsMet: true,
    });
    expect(rows.find((r) => r.userId === 'beto')).toMatchObject({
      readyForExam: false,
      requirementsMet: false,
      requirementGaps: ['Faltan 9 clases'],
    });
  });

  it('keeps the previous readiness when the school has no requirements', async () => {
    seedTwoDiligentStudents();
    gradeRules.evaluate.mockResolvedValue(new Map());

    const rows = await service.getDojoMetrics('prof', 'dojo-1');

    expect(
      rows.every((r) => r.readyForExam && r.requirementsMet === null),
    ).toBe(true);
  });
});
