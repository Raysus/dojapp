import { matching } from '../../test/matchers';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { SchoolSetupService } from './school-setup.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';

describe('SchoolSetupService safety', () => {
  const progress = {
    version: 3,
    step: 5,
    detailsReviewed: true,
    studentApproach: 'LATER',
    completedAt: null,
  };
  const prisma = {
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
    dojo: { findUnique: jest.fn(), update: jest.fn() },
    user: { findUnique: jest.fn() },
    schoolSetupProgress: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    classSlot: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
    feePlan: { findFirst: jest.fn(), count: jest.fn(), create: jest.fn() },
    dojoMembership: { count: jest.fn(), findUnique: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const authz = { assertUserInDojo: jest.fn() };
  let service: SchoolSetupService;
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => unknown) => fn(prisma),
    );
    prisma.schoolSetupProgress.findUnique.mockResolvedValue(progress);
    prisma.schoolSetupProgress.findUniqueOrThrow.mockResolvedValue(progress);
    prisma.schoolSetupProgress.upsert.mockResolvedValue(progress);
    prisma.dojo.findUnique.mockResolvedValue({
      name: 'Escuela',
      style: { name: 'Shotokan', art: 'Karate' },
    });
    prisma.user.findUnique.mockResolvedValue({
      name: 'Profesor',
      email: 'qa@example.test',
      emailVerifiedAt: new Date(),
    });
    prisma.dojoMembership.findUnique.mockResolvedValue({ role: 'PROFESSOR' });
    prisma.dojoMembership.count.mockResolvedValue(0);
    prisma.classSlot.findMany.mockResolvedValue([{ id: 'c' }]);
    prisma.classSlot.count.mockResolvedValue(1);
    prisma.feePlan.findFirst.mockResolvedValue({
      name: 'Gratis',
      amountCents: 0,
    });
    prisma.feePlan.count.mockResolvedValue(1);
    service = new SchoolSetupService(
      prisma as unknown as PrismaService,
      authz as unknown as AuthorizationService,
    );
  });
  it('permits readiness without pupils or optional publication/payment services', async () => {
    expect(await service.status('u', 'd')).toMatchObject({
      ready: true,
      students: 0,
    });
    await service.complete('u', 'd', 3);
    expect(prisma.schoolSetupProgress.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: { completedAt: matching.any(Date), step: 5 },
      }),
    );
  });
  it('denies access to a different school before reading setup data', async () => {
    authz.assertUserInDojo.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.status('u', 'other')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.dojo.findUnique).not.toHaveBeenCalled();
  });
  it('rechecks teacher membership inside the transaction', async () => {
    prisma.dojoMembership.findUnique.mockResolvedValue({ role: 'INSTRUCTOR' });
    await expect(service.step('u', 'd', 3, 2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.schoolSetupProgress.update).not.toHaveBeenCalled();
  });
  it('rejects uncertain retries and concurrent stale writes before creating a second class', async () => {
    await expect(
      service.addClass('u', 'd', {
        version: 2,
        weekday: 1,
        name: 'Infantil',
        startTime: '18:00',
        endTime: '19:00',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.classSlot.create).not.toHaveBeenCalled();
  });
  it('does not replace a configured price or existing agreements from setup', async () => {
    await expect(
      service.fees('u', 'd', { version: 3, amountCents: 0, dueDay: 5 }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.feePlan.create).not.toHaveBeenCalled();
    expect(prisma.dojo.update).not.toHaveBeenCalled();
  });
  it('initializes free tuition without enabling automatic dues', async () => {
    prisma.feePlan.findFirst.mockResolvedValue(null);
    await service.fees('u', 'd', { version: 3, amountCents: 0, dueDay: 5 });
    expect(prisma.dojo.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({ feeAutoDues: false }),
      }),
    );
    expect(prisma.auditEvent.create).toHaveBeenCalledTimes(1);
  });
  it('refuses completion if the real schedule was removed', async () => {
    prisma.classSlot.count.mockResolvedValue(0);
    await expect(service.complete('u', 'd', 3)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.auditEvent.create).not.toHaveBeenCalled();
  });
});
