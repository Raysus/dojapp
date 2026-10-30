import { matching } from '../../test/matchers';
import { BadRequestException } from '@nestjs/common';
import { FeeAgreementMode, LedgerStatus } from '@prisma/client';
import { FeesService } from './fees.service';

describe('FeesService', () => {
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    user: { findUniqueOrThrow: jest.fn() },
    dojo: { findUnique: jest.fn(), updateMany: jest.fn() },
    feePlan: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    feeAgreement: { findMany: jest.fn() },
    dojoMembership: { findMany: jest.fn(), findFirst: jest.fn() },
    studentFee: { findMany: jest.fn() },
    ledgerEntry: { findMany: jest.fn(), createMany: jest.fn() },
    feeMandate: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: FeesService;

  const general = {
    id: 'general',
    name: 'Mensualidad',
    description: null,
    amountCents: 30000,
    isDefault: true,
  };
  const twice = {
    id: 'twice',
    name: '2 veces por semana',
    description: null,
    amountCents: 22000,
    isDefault: false,
  };
  const siblings = {
    id: 'siblings',
    name: 'Hermanos',
    description: null,
    mode: FeeAgreementMode.PERCENT_OFF,
    value: 20,
  };
  const scholarship = {
    id: 'beca',
    name: 'Beca',
    description: null,
    mode: FeeAgreementMode.PERCENT_OFF,
    value: 100,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUniqueOrThrow.mockResolvedValue({
      accessMode: 'INDEPENDENT',
      birthDate: new Date('1990-01-01'),
    });
    service = new FeesService(prisma as never);
    prisma.dojo.findUnique.mockResolvedValue({
      feeDueDay: 10,
      organizationId: null,
    });
    prisma.feePlan.findMany.mockResolvedValue([general, twice]);
    prisma.feeAgreement.findMany.mockResolvedValue([siblings, scholarship]);
    prisma.dojoMembership.findMany.mockResolvedValue([
      { user: { id: 'ana', name: 'Ana' } },
      { user: { id: 'beto', name: 'Beto' } },
      { user: { id: 'caro', name: 'Caro' } },
      { user: { id: 'dani', name: 'Dani' } },
    ]);
    prisma.studentFee.findMany.mockResolvedValue([
      { userId: 'beto', planId: 'twice', agreementId: 'siblings' },
      { userId: 'caro', planId: null, agreementId: 'beca' },
    ]);
    prisma.ledgerEntry.findMany.mockResolvedValue([{ studentId: 'dani' }]);
    prisma.ledgerEntry.createMany.mockImplementation(
      ({ data }: { data: unknown[] }) => ({
        count: data.length,
      }),
    );
    prisma.feeMandate.findMany.mockResolvedValue([]);
  });

  it('creates one pending fee per student with plan, agreement and due day', async () => {
    const res = await service.generateDues('d1', '2026-11', 'sensei');

    expect(res).toEqual({ period: '2026-11', created: 2 });
    const rows = (
      (prisma.ledgerEntry.createMany.mock.calls as unknown[][])[0][0] as {
        data: Array<{ dueOn: Date }>;
        skipDuplicates?: boolean;
      }
    ).data;
    expect(rows).toEqual([
      matching.objectContaining({
        studentId: 'ana',
        amountCents: 30000,
        status: LedgerStatus.PENDING,
        category: 'mensualidad',
        title: 'Mensualidad noviembre 2026 · Ana',
        note: 'Mensualidad',
        period: '2026-11',
        createdById: 'sensei',
      }),
      matching.objectContaining({
        studentId: 'beto',
        amountCents: 17600,
        note: '2 veces por semana · Hermanos',
      }),
    ]);
    expect(rows[0].dueOn.toISOString().slice(0, 10)).toBe('2026-11-10');
    expect(
      (
        (prisma.ledgerEntry.createMany.mock.calls as unknown[][])[0][0] as {
          data: Array<{ dueOn: Date }>;
          skipDuplicates?: boolean;
        }
      ).skipDuplicates,
    ).toBe(true);
  });

  it('refuses to generate before the general fee exists', async () => {
    prisma.feePlan.findMany.mockResolvedValue([twice]);
    await expect(
      service.generateDues('d1', '2026-11', 'sensei'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('makes the first plan the general fee and starts automatic fees next month', async () => {
    prisma.feePlan.count.mockResolvedValue(0);
    prisma.$transaction.mockImplementation(
      (fn: (client: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.feePlan.create.mockResolvedValue(general);

    await service.createPlan('d1', { name: 'Mensualidad', amountCents: 30000 });

    expect(
      (
        (prisma.feePlan.create.mock.calls as unknown[][])[0][0] as {
          data: { isDefault: boolean };
        }
      ).data.isDefault,
    ).toBe(true);
    expect(prisma.dojo.updateMany).toHaveBeenCalledWith({
      where: { id: 'd1', feeDuesFrom: null },
      data: { feeDuesFrom: matching.stringMatching(/^\d{4}-\d{2}$/) },
    });
  });
});
