import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  DojoRole,
  ExamCallStatus,
  LedgerKind,
  LedgerStatus,
  UserRole,
} from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { BillingService } from '../billing/billing.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FinanceService } from './finance.service';

describe('FinanceService', () => {
  let service: FinanceService;
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    user: { findUnique: jest.fn() },
    dojo: { findUnique: jest.fn(), findMany: jest.fn() },
    familyLedgerAdjustment: { count: jest.fn() },
    bankAllocation: { count: jest.fn() },
    ledgerEntry: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    examCall: { count: jest.fn() },
    attendance: { groupBy: jest.fn(), count: jest.fn() },
    dojoMembership: { findMany: jest.fn(), count: jest.fn() },
    dojoSubscription: { findUnique: jest.fn() },
    feeCheckout: { count: jest.fn() },
  };
  const authz = { assertDojoRole: jest.fn() };
  const billing = { getUsage: jest.fn() };
  const audit = { record: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.bankAllocation.count.mockResolvedValue(0);
    prisma.$transaction.mockImplementation(
      (fn: (client: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.user.findUnique.mockResolvedValue({ role: UserRole.PROFESSOR });
    authz.assertDojoRole.mockResolvedValue({ role: DojoRole.PROFESSOR });
    prisma.feeCheckout.count.mockResolvedValue(0);
    prisma.familyLedgerAdjustment.count.mockResolvedValue(0);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FinanceService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: authz },
        { provide: BillingService, useValue: billing },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = module.get(FinanceService);
  });

  it('records a paid income in the dojo cashbook', async () => {
    prisma.dojo.findUnique.mockResolvedValue({
      id: 'dojo-1',
      organizationId: 'org-1',
    });
    prisma.ledgerEntry.create.mockResolvedValue({
      id: 'led-1',
      kind: LedgerKind.INCOME,
      status: LedgerStatus.PAID,
      category: 'mensualidad',
      title: 'Marzo · Ana',
      note: null,
      amountCents: 25_000,
      currency: 'CLP',
      occurredOn: new Date('2026-09-01T12:00:00.000Z'),
      dueOn: null,
      paidOn: new Date('2026-09-01T12:00:00.000Z'),
      dojoId: 'dojo-1',
      dojo: { id: 'dojo-1', name: 'Central' },
    });

    const row = await service.create('dojo-1', 'prof-1', {
      kind: 'INCOME',
      category: 'mensualidad',
      title: 'Marzo · Ana',
      amountCents: 25_000,
      paid: true,
    });

    expect(authz.assertDojoRole).toHaveBeenCalledWith('prof-1', 'dojo-1', [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
    expect(row.status).toBe('PAID');
    expect(row.categoryLabel).toBe('Mensualidad');
  });

  it('rejects an unknown category', async () => {
    await expect(
      service.create('dojo-1', 'prof-1', {
        kind: 'EXPENSE',
        category: 'bitcoin',
        title: 'Nope',
        amountCents: 10,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('marks an entry as paid', async () => {
    prisma.ledgerEntry.findFirst.mockResolvedValue({
      id: 'led-1',
      kind: LedgerKind.EXPENSE,
      status: LedgerStatus.PENDING,
      category: 'arriendo',
      title: 'Arriendo septiembre',
      note: null,
      amountCents: 400_000,
      occurredOn: new Date('2026-09-05T12:00:00.000Z'),
      dueOn: new Date('2026-09-10T12:00:00.000Z'),
      paidOn: null,
    });
    prisma.ledgerEntry.update.mockResolvedValue({
      id: 'led-1',
      kind: LedgerKind.EXPENSE,
      status: LedgerStatus.PAID,
      category: 'arriendo',
      title: 'Arriendo septiembre',
      note: null,
      amountCents: 400_000,
      currency: 'CLP',
      occurredOn: new Date('2026-09-05T12:00:00.000Z'),
      dueOn: new Date('2026-09-10T12:00:00.000Z'),
      paidOn: new Date('2026-09-19T12:00:00.000Z'),
      dojoId: 'dojo-1',
      dojo: { id: 'dojo-1', name: 'Central' },
    });

    const row = await service.update('dojo-1', 'led-1', 'prof-1', {
      status: 'PAID',
    });
    expect(row.status).toBe('PAID');
    expect(prisma.ledgerEntry.update).toHaveBeenCalled();
  });

  describe('fees paid online', () => {
    const paidOnline = {
      id: 'led-2',
      kind: LedgerKind.INCOME,
      status: LedgerStatus.PAID,
      category: 'mensualidad',
      title: 'Octubre · Ana',
      note: 'Pagada con Mercado Pago',
      amountCents: 30_000,
      occurredOn: new Date('2026-10-01T12:00:00.000Z'),
      dueOn: null,
      paidOn: new Date('2026-10-03T12:00:00.000Z'),
    };

    beforeEach(() => {
      prisma.ledgerEntry.findFirst.mockResolvedValue(paidOnline);
      prisma.feeCheckout.count.mockImplementation(
        ({ where }: { where: { provider: string } }) =>
          Promise.resolve(where.provider === 'TUU' ? 0 : 1),
      );
    });

    it('only the professor can reopen it or change the amount', async () => {
      authz.assertDojoRole.mockResolvedValue({ role: DojoRole.INSTRUCTOR });
      await expect(
        service.update('dojo-1', 'led-2', 'inst-1', { status: 'PENDING' }),
      ).rejects.toThrow('Solo el profesor a cargo');
      await expect(
        service.update('dojo-1', 'led-2', 'inst-1', { amountCents: 1 }),
      ).rejects.toThrow('Solo el profesor a cargo');
      expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
    });

    it('still lets the instructor fix the title or note', async () => {
      authz.assertDojoRole.mockResolvedValue({ role: DojoRole.INSTRUCTOR });
      prisma.ledgerEntry.update.mockResolvedValue({
        ...paidOnline,
        currency: 'CLP',
        dojoId: 'dojo-1',
        dojo: null,
      });
      await service.update('dojo-1', 'led-2', 'inst-1', { note: 'Octubre' });
      expect(prisma.ledgerEntry.update).toHaveBeenCalled();
    });

    it('cannot be deleted, not even by the professor', async () => {
      await expect(service.remove('dojo-1', 'led-2', 'prof-1')).rejects.toThrow(
        'no se puede borrar',
      );
      expect(prisma.ledgerEntry.delete).not.toHaveBeenCalled();
    });
  });

  it('throws when updating a missing entry', async () => {
    prisma.ledgerEntry.findFirst.mockResolvedValue(null);
    await expect(
      service.update('dojo-1', 'nope', 'prof-1', { status: 'PAID' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('summarizes overdue payments and pending exams', async () => {
    prisma.dojo.findUnique.mockResolvedValue({
      id: 'dojo-1',
      name: 'Central',
      organizationId: null,
      organization: null,
    });
    prisma.ledgerEntry.findMany.mockResolvedValue([
      {
        id: 'led-1',
        kind: LedgerKind.EXPENSE,
        status: LedgerStatus.PENDING,
        amountCents: 80_000,
        occurredOn: new Date('2026-09-01T12:00:00.000Z'),
        dueOn: new Date('2026-09-01T12:00:00.000Z'),
        title: 'Luz',
      },
    ]);
    prisma.examCall.count.mockResolvedValue(2);
    prisma.attendance.groupBy.mockResolvedValue([]);
    prisma.attendance.count.mockResolvedValue(0);
    prisma.dojoMembership.count.mockResolvedValue(10);
    prisma.dojoSubscription.findUnique.mockResolvedValue({
      startedAt: new Date('2026-01-15T12:00:00.000Z'),
    });
    billing.getUsage.mockResolvedValue({
      dojoId: 'dojo-1',
      planName: 'Dojo',
      priceCents: 20_900,
      currency: 'CLP',
      requiresQuote: false,
      used: 10,
      cap: 35,
      atCap: false,
      status: 'ACTIVE',
    });

    const summary = await service.summary('dojo-1', 'prof-1', {
      month: '2026-09',
    });
    expect(summary.kpis.overdueCount).toBe(1);
    expect(summary.kpis.pendingExams).toBe(2);
    expect(summary.notices.some((item) => /vencido/.test(item.title))).toBe(
      true,
    );
    expect(prisma.examCall.count).toHaveBeenCalledWith({
      where: { dojoId: { in: ['dojo-1'] }, status: ExamCallStatus.PENDING },
    });
  });
  it('retains bank receipts when editing money or deleting a reconciled movement', async () => {
    prisma.ledgerEntry.findFirst.mockResolvedValue({
      id: 'bank',
      kind: 'INCOME',
      status: 'PENDING',
      amountCents: 100,
      occurredOn: new Date('2026-10-01'),
      paidOn: null,
    });
    prisma.bankAllocation.count.mockResolvedValue(1);
    await expect(
      service.update('dojo', 'bank', 'teacher', { amountCents: 50 }),
    ).rejects.toThrow('conciliaciones bancarias');
    await expect(service.remove('dojo', 'bank', 'teacher')).rejects.toThrow(
      'conciliaciones bancarias',
    );
    expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
    expect(prisma.ledgerEntry.delete).not.toHaveBeenCalled();
  });
});
