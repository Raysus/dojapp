import { matching } from '../../test/matchers';
import { BadRequestException } from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service';
import { BillingService } from '../billing/billing.service';
import { PrismaService } from '../prisma/prisma.service';
import { BudoService } from './budo.service';

describe('BudoService', () => {
  const prisma = {
    dojo: { findUnique: jest.fn(), findMany: jest.fn() },
    dojoMembership: {
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    budoRecord: {
      createMany: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      delete: jest.fn(),
    },
    studentGrade: {
      findUnique: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    studentProfile: { findUnique: jest.fn(), upsert: jest.fn() },
    examCall: { updateMany: jest.fn() },
    studentTransfer: { create: jest.fn(), findMany: jest.fn() },
    grade: { findMany: jest.fn() },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
  };
  const authz = {
    assertInstructorInDojo: jest.fn(),
    assertProfessorInDojo: jest.fn(),
    assertStudentInDojo: jest.fn(),
  };
  const billing = { assertCanAddStudentSeat: jest.fn() };
  let service: BudoService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BudoService(
      prisma as unknown as PrismaService,
      authz as unknown as AuthorizationService,
      billing as unknown as BillingService,
    );
  });

  it('records one seminar for everyone who went', async () => {
    prisma.dojoMembership.count.mockResolvedValue(2);
    await service.add('d1', 'prof', {
      userIds: ['ana', 'beto', 'ana'],
      kind: 'SEMINAR',
      title: ' Seminario de kata con Sensei Tanaka ',
      date: '2026-09-20',
      hours: 4,
    });
    const rows = (
      (prisma.budoRecord.createMany.mock.calls as unknown[][])[0][0] as {
        data: Array<{ userId: string }>;
      }
    ).data;
    expect(rows.map((r: { userId: string }) => r.userId)).toEqual([
      'ana',
      'beto',
    ]);
    expect(rows[0]).toMatchObject({
      dojoId: 'd1',
      kind: 'SEMINAR',
      title: 'Seminario de kata con Sensei Tanaka',
      hours: 4,
    });
  });

  it('only records students of the school', async () => {
    prisma.dojoMembership.count.mockResolvedValue(1);
    await expect(
      service.add('d1', 'prof', {
        userIds: ['ana', 'otro'],
        kind: 'COURSE',
        title: 'Curso',
        date: '2026-09-20',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  describe('transfer', () => {
    const from = {
      organizationId: 'org',
      styleId: 'shotokan',
      name: 'Sede Centro',
    };

    it('only moves students inside the same organization', async () => {
      prisma.dojo.findUnique.mockResolvedValueOnce(from).mockResolvedValueOnce({
        ...from,
        organizationId: 'otra',
        name: 'Otra',
      });
      await expect(
        service.transfer('d1', 'ana', 'prof', { toDojoId: 'd2' }),
      ).rejects.toThrow(
        'Solo puedes trasladar alumnos entre escuelas de la misma organización',
      );
    });

    it('carries grade and health data but not private notes, and leaves a record', async () => {
      prisma.dojo.findUnique
        .mockResolvedValueOnce(from)
        .mockResolvedValueOnce({ ...from, name: 'Sede Norte' });
      prisma.dojoMembership.findUnique.mockResolvedValue(null);
      prisma.studentGrade.findUnique.mockResolvedValue({ gradeId: 'g5' });
      prisma.studentProfile.findUnique.mockResolvedValue({
        emergencyName: 'Mamá',
        emergencyPhone: '+56911111111',
        medicalNotes: 'Asma',
      });

      const out = await service.transfer('d1', 'ana', 'prof', {
        toDojoId: 'd2',
        note: 'Se cambió de comuna',
      });

      expect(out).toEqual({
        ok: true,
        toDojoName: 'Sede Norte',
        gradeCarried: true,
      });
      expect(billing.assertCanAddStudentSeat).toHaveBeenCalledWith('d2');
      expect(prisma.dojoMembership.create).toHaveBeenCalledWith({
        data: { userId: 'ana', dojoId: 'd2', role: 'STUDENT' },
      });
      expect(prisma.studentGrade.create).toHaveBeenCalledWith({
        data: { userId: 'ana', dojoId: 'd2', gradeId: 'g5' },
      });
      expect(prisma.studentProfile.findUnique).toHaveBeenCalledWith(
        matching.objectContaining({
          select: {
            emergencyName: true,
            emergencyPhone: true,
            medicalNotes: true,
          },
        }),
      );
      expect(prisma.studentTransfer.create).toHaveBeenCalledWith({
        data: matching.objectContaining({
          fromDojoId: 'd1',
          toDojoId: 'd2',
          gradeId: 'g5',
          note: 'Se cambió de comuna',
        }),
      });
      expect(prisma.dojoMembership.delete).toHaveBeenCalledWith({
        where: { userId_dojoId: { userId: 'ana', dojoId: 'd1' } },
      });
    });

    it('does not carry the grade to a school of another style', async () => {
      prisma.dojo.findUnique
        .mockResolvedValueOnce(from)
        .mockResolvedValueOnce({ ...from, styleId: 'goju', name: 'Goju' });
      prisma.dojoMembership.findUnique.mockResolvedValue(null);
      prisma.studentGrade.findUnique.mockResolvedValue({ gradeId: 'g5' });
      prisma.studentProfile.findUnique.mockResolvedValue(null);

      const out = await service.transfer('d1', 'ana', 'prof', {
        toDojoId: 'd2',
      });

      expect(out.gradeCarried).toBe(false);
      expect(prisma.studentGrade.create).not.toHaveBeenCalled();
    });

    it('says so when the student is already there', async () => {
      prisma.dojo.findUnique
        .mockResolvedValueOnce(from)
        .mockResolvedValueOnce({ ...from, name: 'Sede Norte' });
      prisma.dojoMembership.findUnique.mockResolvedValue({ id: 'm' });
      await expect(
        service.transfer('d1', 'ana', 'prof', { toDojoId: 'd2' }),
      ).rejects.toThrow('Ya es parte de Sede Norte');
    });
  });
});
