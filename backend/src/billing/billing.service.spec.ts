import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DojoRole, SubscriptionStatus, type Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BillingService } from './billing.service';

describe('BillingService', () => {
  let service: BillingService;
  const prisma = {
    billingPlan: { findUnique: jest.fn(), findMany: jest.fn() },
    dojoSubscription: {
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    dojoMembership: { count: jest.fn(), findUnique: jest.fn() },
    dojo: { findUnique: jest.fn(), findMany: jest.fn() },
    billingInquiry: { create: jest.fn(), findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [BillingService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get(BillingService);
  });

  it('drops an ended paid plan to the free plan', async () => {
    prisma.dojoSubscription.findUnique.mockResolvedValue({
      id: 'sub-1',
      dojoId: 'dojo-1',
      endsAt: new Date(Date.now() - 1000),
    });
    prisma.billingPlan.findUnique.mockResolvedValue({
      id: 'plan-dojo',
      slug: 'dojo',
    });
    prisma.dojoSubscription.update.mockResolvedValue({ id: 'sub-1' });

    await service.ensureDefaultSubscription('dojo-1');

    expect(prisma.dojoSubscription.update).toHaveBeenCalledWith({
      where: { dojoId: 'dojo-1' },
      data: {
        planId: 'plan-dojo',
        status: SubscriptionStatus.ACTIVE,
        provider: 'NONE',
        externalId: null,
        payerEmail: null,
        agreedAmountCents: null,
        nextChargeAt: null,
        endsAt: null,
      },
    });
  });

  it('keeps a cancelled paid plan until its paid month ends', async () => {
    const existing = {
      id: 'sub-1',
      dojoId: 'dojo-1',
      endsAt: new Date(Date.now() + 86_400_000),
    };
    prisma.dojoSubscription.findUnique.mockResolvedValue(existing);

    await expect(service.ensureDefaultSubscription('dojo-1')).resolves.toBe(
      existing,
    );
    expect(prisma.dojoSubscription.update).not.toHaveBeenCalled();
  });

  it('allows adding a student already on the roster', async () => {
    prisma.dojoMembership.findUnique.mockResolvedValue({
      role: DojoRole.STUDENT,
    });
    await expect(
      service.assertCanAddStudentSeat('dojo-1', 'user-1'),
    ).resolves.toBeUndefined();
    expect(prisma.dojoMembership.count).not.toHaveBeenCalled();
  });

  it('blocks a new seat when the free plan is full', async () => {
    prisma.dojoMembership.findUnique.mockResolvedValue(null);
    prisma.dojoSubscription.findUnique
      .mockResolvedValueOnce({ id: 'sub-1' })
      .mockResolvedValueOnce({
        status: SubscriptionStatus.ACTIVE,
        plan: {
          id: 'plan-dojo',
          slug: 'dojo',
          name: 'Hajime',
          priceCents: 0,
          currency: 'CLP',
          requiresQuote: false,
          maxActiveStudents: 15,
        },
      });
    prisma.dojoMembership.count.mockResolvedValue(15);

    await expect(
      service.assertCanAddStudentSeat('dojo-1', 'user-2'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([0, 10])(
    'checks seat capacity and creates the first subscription through the caller transaction (used=%i)',
    async (used) => {
      const tx = {
        billingPlan: {
          findUnique: jest.fn().mockResolvedValue({ id: 'plan-dojo' }),
        },
        dojoSubscription: {
          findUnique: jest
            .fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValue({
              status: SubscriptionStatus.ACTIVE,
              plan: {
                id: 'plan-dojo',
                slug: 'dojo',
                name: 'Hajime',
                priceCents: 0,
                currency: 'CLP',
                requiresQuote: false,
                maxActiveStudents: 10,
              },
            }),
          create: jest.fn().mockResolvedValue({ id: 'sub' }),
        },
        dojoMembership: {
          findUnique: jest.fn().mockResolvedValue(null),
          count: jest.fn().mockResolvedValue(used),
        },
      };
      const attempt = service.assertCanAddStudentSeat(
        'dojo-1',
        'child',
        tx as unknown as Prisma.TransactionClient,
      );
      if (used === 10)
        await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      else await expect(attempt).resolves.toBeUndefined();
      expect(tx.dojoSubscription.create).toHaveBeenCalledWith({
        data: {
          dojoId: 'dojo-1',
          planId: 'plan-dojo',
          status: SubscriptionStatus.ACTIVE,
        },
      });
      expect(prisma.dojoSubscription.findUnique).not.toHaveBeenCalled();
      expect(prisma.dojoMembership.count).not.toHaveBeenCalled();
      expect(prisma.billingPlan.findUnique).not.toHaveBeenCalled();
    },
  );

  it('reports exam readiness only for capable plans', async () => {
    prisma.dojoSubscription.findUnique
      .mockResolvedValueOnce({ id: 'sub-1' })
      .mockResolvedValueOnce({
        status: SubscriptionStatus.ACTIVE,
        plan: { slug: 'honbu' },
      });
    await expect(
      service.hasCapability('dojo-1', 'exam_readiness_stats'),
    ).resolves.toBe(true);

    prisma.dojoSubscription.findUnique
      .mockResolvedValueOnce({ id: 'sub-1' })
      .mockResolvedValueOnce({
        status: SubscriptionStatus.ACTIVE,
        plan: { slug: 'dojo' },
      });
    await expect(
      service.hasCapability('dojo-1', 'exam_readiness_stats'),
    ).resolves.toBe(false);
  });
});
