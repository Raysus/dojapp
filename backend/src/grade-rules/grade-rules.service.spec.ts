import { matching } from '../../test/matchers';
import { BadRequestException } from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { GradeRulesService } from './grade-rules.service';

const day = (iso: string) => new Date(`${iso}T12:00:00.000Z`);

describe('GradeRulesService', () => {
  const prisma = {
    dojo: { findUnique: jest.fn() },
    grade: { findMany: jest.fn() },
    gradeRequirement: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    studentGrade: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    gradePromotion: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
    attendance: { findMany: jest.fn() },
    stripeAward: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  };
  const authz = {
    assertInstructorInDojo: jest.fn(),
    assertProfessorInDojo: jest.fn(),
    assertStudentInDojo: jest.fn(),
  };
  let service: GradeRulesService;

  const grades = [
    { id: 'g8', name: '8° kyu', order: 1 },
    { id: 'g7', name: '7° kyu', order: 2 },
    { id: 'g6', name: '6° kyu', order: 3 },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.dojo.findUnique.mockResolvedValue({ styleId: 'style-1' });
    prisma.grade.findMany.mockResolvedValue(grades);
    service = new GradeRulesService(
      prisma as unknown as PrismaService,
      authz as unknown as AuthorizationService,
    );
  });

  it('only lets the head sensei save rules for grades of the school style', async () => {
    await expect(
      service.save('dojo-1', 'prof', {
        items: [{ gradeId: 'other-style', minMonths: 3 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(authz.assertProfessorInDojo).toHaveBeenCalledWith('prof', 'dojo-1');
    expect(prisma.gradeRequirement.upsert).not.toHaveBeenCalled();
  });

  it('stores empty or zero values as no requirement', async () => {
    prisma.gradeRequirement.findMany.mockResolvedValue([]);
    await service.save('dojo-1', 'prof', {
      items: [{ gradeId: 'g7', minMonths: 0, minClasses: 24, stripes: 3 }],
    });
    expect(prisma.gradeRequirement.upsert).toHaveBeenCalledWith(
      matching.objectContaining({
        update: { minMonths: null, minClasses: 24, minAge: null, stripes: 3 },
      }),
    );
  });

  it('counts time and classes from the promotion to the current grade', async () => {
    prisma.gradeRequirement.findMany.mockResolvedValue([
      {
        gradeId: 'g8',
        minMonths: null,
        minClasses: null,
        minAge: null,
        stripes: 4,
      },
      { gradeId: 'g7', minMonths: 3, minClasses: 3, minAge: null, stripes: 0 },
    ]);
    prisma.studentGrade.findMany.mockResolvedValue([
      {
        userId: 'ana',
        gradeId: 'g8',
        stripes: 2,
        createdAt: day('2025-01-01'),
      },
    ]);
    prisma.gradePromotion.findMany.mockResolvedValue([
      { userId: 'ana', toGradeId: 'g8', promotedAt: day('2026-06-10') },
    ]);
    prisma.user.findMany.mockResolvedValue([{ id: 'ana', birthDate: null }]);
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 'ana', date: day('2026-06-12') },
      { userId: 'ana', date: day('2026-07-01') },
    ]);

    const result = await service.evaluate('dojo-1', ['ana'], day('2026-09-29'));

    expect(result.get('ana')).toMatchObject({
      stripes: 2,
      maxStripes: 4,
      nextGrade: { id: 'g7', name: '7° kyu' },
      requirements: {
        met: false,
        monthsInGrade: 3,
        classesInGrade: 2,
        gaps: ['Faltan 1 clase'],
      },
    });
  });

  it('awards a stripe up to the grade maximum and keeps the record', async () => {
    prisma.studentGrade.findUnique
      .mockResolvedValueOnce({ id: 'sg', gradeId: 'g8', stripes: 1 })
      .mockResolvedValue(null);
    prisma.gradeRequirement.findUnique.mockResolvedValue({ stripes: 4 });

    await service.changeStripes('dojo-1', 'ana', 'prof', 1);

    expect(prisma.studentGrade.update).toHaveBeenCalledWith({
      where: { id: 'sg' },
      data: { stripes: 2 },
    });
    expect(prisma.stripeAward.create).toHaveBeenCalledWith({
      data: {
        dojoId: 'dojo-1',
        userId: 'ana',
        gradeId: 'g8',
        stripe: 2,
        awardedById: 'prof',
      },
    });
  });

  it('removing a stripe undoes its last award', async () => {
    prisma.studentGrade.findUnique
      .mockResolvedValueOnce({ id: 'sg', gradeId: 'g8', stripes: 2 })
      .mockResolvedValue(null);
    prisma.gradeRequirement.findUnique.mockResolvedValue({ stripes: 4 });
    prisma.stripeAward.findFirst.mockResolvedValue({ id: 'award-2' });

    await service.changeStripes('dojo-1', 'ana', 'prof', -1);

    expect(prisma.studentGrade.update).toHaveBeenCalledWith({
      where: { id: 'sg' },
      data: { stripes: 1 },
    });
    expect(prisma.stripeAward.delete).toHaveBeenCalledWith({
      where: { id: 'award-2' },
    });
  });

  it('does not go past the maximum', async () => {
    prisma.studentGrade.findUnique
      .mockResolvedValueOnce({ id: 'sg', gradeId: 'g8', stripes: 4 })
      .mockResolvedValue(null);
    prisma.gradeRequirement.findUnique.mockResolvedValue({ stripes: 4 });

    await service.changeStripes('dojo-1', 'ana', 'prof', 1);

    expect(prisma.studentGrade.update).not.toHaveBeenCalled();
  });

  it('explains when the grade has no stripes', async () => {
    prisma.studentGrade.findUnique.mockResolvedValue({
      id: 'sg',
      gradeId: 'g8',
      stripes: 0,
    });
    prisma.gradeRequirement.findUnique.mockResolvedValue(null);
    await expect(
      service.changeStripes('dojo-1', 'ana', 'prof', 1),
    ).rejects.toThrow('Este grado no tiene tiras configuradas');
  });
});
