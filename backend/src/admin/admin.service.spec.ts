import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DojoRole, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BillingService } from '../billing/billing.service';
import { AdminService } from './admin.service';

describe('AdminService users', () => {
  let service: AdminService;
  const prisma = {
    user: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    dojo: { findUnique: jest.fn() },
    attendance: { count: jest.fn() },
    examCall: { count: jest.fn() },
    ledgerEntry: { count: jest.fn() },
    gradePromotion: { count: jest.fn() },
    content: { count: jest.fn() },
    refreshToken: { deleteMany: jest.fn() },
    studentContent: { deleteMany: jest.fn() },
    studentProgressSnapshot: { deleteMany: jest.fn() },
    studentGrade: { deleteMany: jest.fn() },
    userStyle: { deleteMany: jest.fn() },
    dojoMembership: {
      deleteMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  const billing = {
    assertCanAddStudentSeat: jest.fn(),
    ensureDefaultSubscription: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((ops: Promise<unknown>[]) =>
      resolveAction(() => Promise.all(ops)),
    );
    const module = await Test.createTestingModule({
      providers: [
        AdminService,
        { provide: PrismaService, useValue: prisma },
        { provide: BillingService, useValue: billing },
      ],
    }).compile();
    service = module.get(AdminService);
  });

  it('describes app and dojo profiles', () => {
    const meta = service.meta();
    expect(meta.appProfiles.map((p) => p.id)).toEqual([
      'ADMIN',
      'PROFESSOR',
      'STUDENT',
    ]);
    expect(
      meta.dojoProfiles.find((p) => p.id === 'INSTRUCTOR')?.occupiesStudentSeat,
    ).toBe(false);
    expect(
      meta.dojoProfiles.find((p) => p.id === 'STUDENT')?.occupiesStudentSeat,
    ).toBe(true);
  });

  it('searches and paginates operational accounts in the database without truncating to 200', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: 'result', email: 'ana@example.cl' },
    ]);
    prisma.user.count.mockResolvedValue(245);
    const data = await service.registryUsers({
      page: 12,
      pageSize: 20,
      q: ' Ana ',
      role: UserRole.STUDENT,
    });
    expect(data.total).toBe(245);
    expect(
      (prisma.user.findMany.mock.calls as unknown[][])[0][0] as {
        where?: unknown;
        take?: number;
      },
    ).toMatchObject({
      skip: 220,
      take: 20,
    });
    const where = JSON.stringify(
      (
        (prisma.user.findMany.mock.calls as unknown[][])[0][0] as {
          where?: unknown;
          take?: number;
        }
      ).where,
    );
    expect(where).toContain('@demo.dojirapp.cl');
    expect(where).toContain('"NOT"');
    expect(where).toContain('"contains":"Ana"');
    expect(
      (
        (prisma.user.count.mock.calls as unknown[][])[0][0] as {
          where?: unknown;
        }
      ).where,
    ).toEqual(
      (
        (prisma.user.findMany.mock.calls as unknown[][])[0][0] as {
          where?: unknown;
          take?: number;
        }
      ).where,
    );
  });

  it('returns an allowlisted record with an MFA flag, never an MFA secret', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'u1',
      name: 'Ana',
      mfaEnabledAt: new Date(),
      dojoMemberships: [],
    });
    const user = await service.registryUser('u1');
    expect(user.mfaEnabled).toBe(true);
    expect(user).not.toHaveProperty('mfaEnabledAt');
    const select = (
      (prisma.user.findFirst.mock.calls as unknown[][])[0][0] as {
        select?: unknown;
      }
    ).select;
    expect(select).not.toHaveProperty('passwordHash');
    expect(select).not.toHaveProperty('mfaSecret');
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.registryUser('demo')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('updates name and role', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u2',
      email: 'a@dojo.cl',
      name: 'Ana',
      role: UserRole.STUDENT,
    });
    prisma.user.update.mockResolvedValue({
      id: 'u2',
      email: 'a@dojo.cl',
      name: 'Ana Sensei',
      role: UserRole.PROFESSOR,
      createdAt: new Date(),
    });

    const updated = await service.updateUser(
      'u2',
      { name: 'Ana Sensei', role: UserRole.PROFESSOR },
      'admin-1',
    );
    expect(updated.role).toBe(UserRole.PROFESSOR);
    expect(prisma.user.update).toHaveBeenCalled();
  });

  it('blocks deleting the last admin', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'admin-2',
      role: UserRole.ADMIN,
    });
    prisma.user.count.mockResolvedValue(0);
    await expect(
      service.deleteUser('admin-2', 'admin-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks deleting yourself', async () => {
    await expect(
      service.deleteUser('admin-1', 'admin-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks delete when the user has attendance', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u2',
      role: UserRole.STUDENT,
    });
    prisma.attendance.count.mockResolvedValue(3);
    prisma.examCall.count.mockResolvedValue(0);
    prisma.ledgerEntry.count.mockResolvedValue(0);
    prisma.gradePromotion.count.mockResolvedValue(0);
    prisma.content.count.mockResolvedValue(0);
    await expect(service.deleteUser('u2', 'admin-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('deletes a user without history', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u2',
      role: UserRole.STUDENT,
    });
    prisma.attendance.count.mockResolvedValue(0);
    prisma.examCall.count.mockResolvedValue(0);
    prisma.ledgerEntry.count.mockResolvedValue(0);
    prisma.gradePromotion.count.mockResolvedValue(0);
    prisma.content.count.mockResolvedValue(0);
    prisma.refreshToken.deleteMany.mockResolvedValue({ count: 0 });
    prisma.studentContent.deleteMany.mockResolvedValue({ count: 0 });
    prisma.studentProgressSnapshot.deleteMany.mockResolvedValue({ count: 0 });
    prisma.studentGrade.deleteMany.mockResolvedValue({ count: 0 });
    prisma.userStyle.deleteMany.mockResolvedValue({ count: 0 });
    prisma.dojoMembership.deleteMany.mockResolvedValue({ count: 1 });
    prisma.user.delete.mockResolvedValue({ id: 'u2' });

    await expect(service.deleteUser('u2', 'admin-1')).resolves.toEqual({
      ok: true,
    });
    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'u2' } });
  });

  it('unassign fails if there is no membership', async () => {
    prisma.dojoMembership.findUnique.mockResolvedValue(null);
    await expect(
      service.unassignUserFromDojo('u2', 'd1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('turns a guardian-only account into staff instead of keeping two profiles', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'mom',
      role: UserRole.GUARDIAN,
    });
    prisma.dojo.findUnique.mockResolvedValue({ id: 'd1', styleId: 's1' });
    prisma.studentGrade.deleteMany.mockResolvedValue({ count: 0 });

    await service.assignUserToDojo('mom', {
      dojoId: 'd1',
      dojoRole: 'INSTRUCTOR',
    });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'mom' },
      data: { role: UserRole.PROFESSOR },
    });
    expect(prisma.dojoMembership.upsert).toHaveBeenCalledWith(
      matching.objectContaining({
        create: { userId: 'mom', dojoId: 'd1', role: DojoRole.INSTRUCTOR },
      }),
    );
  });

  it('keeps the role of accounts that already have one', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'sensei',
      role: UserRole.PROFESSOR,
    });
    prisma.dojo.findUnique.mockResolvedValue({ id: 'd1', styleId: 's1' });
    prisma.studentGrade.deleteMany.mockResolvedValue({ count: 0 });

    await service.assignUserToDojo('sensei', {
      dojoId: 'd1',
      dojoRole: 'PROFESSOR',
    });

    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
