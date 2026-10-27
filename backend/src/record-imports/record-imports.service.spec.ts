import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { RecordImportsService } from './record-imports.service';

const bankRows = [
  {
    line: 2,
    date: '2026-01-05',
    reference: 'BANK-001',
    amountCents: 30000,
    description: 'Transferencia',
  },
];
const historyRows = [
  { line: 2, date: '2026-01-05', email: 'kid@example.test', present: true },
];
describe('record import confirmation', () => {
  const entry = {
    id: 'charge-1',
    dojoId: 'school',
    kind: 'INCOME',
    status: 'PENDING',
    currency: 'CLP',
    amountCents: 30000,
    parentChargeId: null,
    period: '2026-01',
    studentId: 'kid-1',
    title: 'Enero',
    category: 'mensualidad',
    occurredOn: new Date('2026-01-01'),
    paidOn: null,
    updatedAt: new Date('2026-01-01T12:00:00Z'),
  };
  const db = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    dojoMembership: { findUnique: jest.fn(), findMany: jest.fn() },
    dojo: { findUniqueOrThrow: jest.fn() },
    user: { findUnique: jest.fn() },
    recordImportBatch: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
    recordImportRow: { findMany: jest.fn(), create: jest.fn() },
    classSlot: { findMany: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    classException: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn() },
    attendance: { findMany: jest.fn(), create: jest.fn() },
    ledgerEntry: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    familyLedgerAdjustment: { count: jest.fn() },
    feeCheckout: { count: jest.fn() },
    feeMandate: { count: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const authz = { assertProfessorInDojo: jest.fn() };
  const config = { getOrThrow: jest.fn() };
  let service: RecordImportsService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-27T15:00:00Z'));
    config.getOrThrow.mockReturnValue('local-record-import-test-key');
    db.$transaction.mockImplementation(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(db as unknown as Prisma.TransactionClient),
    );
    db.dojoMembership.findUnique.mockResolvedValue({ role: 'PROFESSOR' });
    db.dojoMembership.findMany.mockResolvedValue([
      {
        userId: 'kid-1',
        user: {
          id: 'kid-1',
          name: 'Alumno QA',
          email: 'kid@example.test',
          rut: '12345678-5',
        },
      },
    ]);
    db.dojo.findUniqueOrThrow.mockResolvedValue({ organizationId: null });
    db.recordImportBatch.findUnique.mockResolvedValue(null);
    db.recordImportBatch.create.mockResolvedValue({ id: 'batch-1' });
    db.recordImportRow.findMany.mockResolvedValue([]);
    db.studentContinuityRecord.findMany.mockResolvedValue([]);
    db.classSlot.findMany.mockResolvedValue([]);
    db.classException.findMany.mockResolvedValue([]);
    db.classVacation.findMany.mockResolvedValue([]);
    db.attendance.findMany.mockResolvedValue([]);
    db.attendance.create.mockResolvedValue({ id: 'attendance-1' });
    db.ledgerEntry.findMany.mockResolvedValue([entry]);
    db.ledgerEntry.findFirst.mockResolvedValue(entry);
    db.ledgerEntry.count.mockResolvedValue(0);
    db.familyLedgerAdjustment.count.mockResolvedValue(0);
    db.feeCheckout.count.mockResolvedValue(0);
    db.feeMandate.count.mockResolvedValue(0);
    service = new RecordImportsService(
      db as unknown as PrismaService,
      authz as unknown as AuthorizationService,
      config as unknown as ConfigService,
    );
  });
  afterEach(() => jest.useRealTimers());
  async function bankInput() {
    const preview = await service.previewBank('school', 'teacher', {
      rows: bankRows,
    });
    return {
      rows: bankRows,
      previewToken: preview.previewToken!,
      selections: [
        {
          line: 2,
          entryId: entry.id,
          expectedAmountCents: 30000,
          expectedUpdatedAt: entry.updatedAt.toISOString(),
        },
      ],
    };
  }
  it('only previews existing identities without creating or modifying records', async () => {
    const result = await service.previewHistory('school', 'teacher', {
      kind: 'ATTENDANCE',
      rows: historyRows,
    });
    expect(result).toMatchObject({
      readyCount: 1,
      errorCount: 0,
      canConfirm: true,
    });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.attendance.create).not.toHaveBeenCalled();
    expect(db.ledgerEntry.update).not.toHaveBeenCalled();
    expect(db.recordImportBatch.create).not.toHaveBeenCalled();
  });
  it('does not overwrite different attendance or import suspended sessions', async () => {
    db.attendance.findMany.mockResolvedValue([
      {
        id: 'old',
        userId: 'kid-1',
        date: new Date('2026-01-05'),
        slotId: '',
        present: false,
        late: false,
      },
    ]);
    const result = await service.previewHistory('school', 'teacher', {
      kind: 'ATTENDANCE',
      rows: historyRows,
    });
    expect(result.rows[0].status).toBe('ERROR');
    expect(result.rows[0].problems.join()).toContain('No se sobrescribirá');
    db.attendance.findMany.mockResolvedValue([]);
    db.classException.findMany.mockResolvedValue([
      { date: new Date('2026-01-05'), status: 'CANCELLED', slotId: '' },
    ]);
    expect(
      (
        await service.previewHistory('school', 'teacher', {
          kind: 'ATTENDANCE',
          rows: historyRows,
        })
      ).rows[0].problems.join(),
    ).toContain('suspendida');
  });
  it('never converts an existing monthly debt to paid through the historical importer', async () => {
    const result = await service.previewHistory('school', 'teacher', {
      kind: 'PAYMENT',
      rows: [
        {
          line: 2,
          date: '2026-01-05',
          email: 'kid@example.test',
          amountCents: 30000,
          reference: 'OLD-001',
          title: 'Enero',
          category: 'mensualidad',
          period: '2026-01',
        },
      ],
    });
    expect(result.rows[0].status).toBe('ERROR');
    expect(result.previewToken).toBeNull();
    expect(db.ledgerEntry.update).not.toHaveBeenCalled();
  });
  it('commits a reviewed attendance row once and returns the original receipt on retry', async () => {
    const preview = await service.previewHistory('school', 'teacher', {
      kind: 'ATTENDANCE',
      rows: historyRows,
    });
    const dto = {
      kind: 'ATTENDANCE' as const,
      rows: historyRows,
      previewToken: preview.previewToken!,
    };
    await expect(
      service.confirmHistory('school', 'teacher', dto),
    ).resolves.toMatchObject({ id: 'batch-1', count: 1, repeated: false });
    expect(db.attendance.create).toHaveBeenCalledTimes(1);
    expect(db.recordImportRow.create).toHaveBeenCalledTimes(1);
    db.recordImportBatch.findUnique.mockResolvedValue({
      id: 'batch-1',
      _count: { rows: 1 },
    });
    await expect(
      service.confirmHistory('school', 'teacher', dto),
    ).resolves.toMatchObject({ id: 'batch-1', repeated: true });
    expect(db.attendance.create).toHaveBeenCalledTimes(1);
  });
  it('requires the responsible professor before any read or write', async () => {
    authz.assertProfessorInDojo.mockRejectedValue(new ForbiddenException());
    await expect(
      service.previewBank('school', 'guardian', { rows: bankRows }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.recordImportRow.findMany).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('rechecks a revoked teaching role in the confirmation transaction', async () => {
    const dto = await bankInput();
    db.dojoMembership.findUnique.mockResolvedValue({ role: 'INSTRUCTOR' });
    await expect(
      service.confirmBank('school', 'teacher', dto),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.ledgerEntry.update).not.toHaveBeenCalled();
  });
  it('checks the exact current amount and version before settling a selected charge', async () => {
    const dto = await bankInput();
    dto.selections[0].expectedAmountCents = 1;
    await expect(
      service.confirmBank('school', 'teacher', dto),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.ledgerEntry.update).not.toHaveBeenCalled();
  });
  it.each(['online', 'family', 'mandate'] as const)(
    'rejects a %s protected charge before changing its state',
    async (protection) => {
      const dto = await bankInput();
      if (protection === 'online') db.feeCheckout.count.mockResolvedValue(1);
      if (protection === 'family')
        db.familyLedgerAdjustment.count.mockResolvedValue(1);
      if (protection === 'mandate') db.feeMandate.count.mockResolvedValue(1);
      await expect(
        service.confirmBank('school', 'teacher', dto),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(db.ledgerEntry.update).not.toHaveBeenCalled();
      expect(db.recordImportRow.create).not.toHaveBeenCalled();
    },
  );
  it('settles only the explicitly selected charge and records the transaction reference hash', async () => {
    const dto = await bankInput();
    await expect(
      service.confirmBank('school', 'teacher', dto),
    ).resolves.toEqual({ id: 'batch-1', count: 1, repeated: false });
    expect(db.ledgerEntry.update).toHaveBeenCalledWith({
      where: { id: 'charge-1' },
      data: { status: 'PAID', paidOn: new Date('2026-01-05') },
    });
    expect(db.recordImportRow.create).toHaveBeenCalledTimes(1);
    expect(db.auditEvent.create).toHaveBeenCalledTimes(1);
    db.recordImportBatch.findUnique.mockResolvedValue({
      id: 'batch-1',
      _count: { rows: 1 },
    });
    await expect(
      service.confirmBank('school', 'teacher', dto),
    ).resolves.toMatchObject({ repeated: true });
    expect(db.ledgerEntry.update).toHaveBeenCalledTimes(1);
  });
  it('rejects altered previews, duplicate selections and reused references with changed amounts', async () => {
    const dto = await bankInput();
    await expect(
      service.confirmBank('school', 'teacher', {
        ...dto,
        rows: [{ ...bankRows[0], amountCents: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.$transaction).not.toHaveBeenCalled();
    await expect(
      service.confirmBank('school', 'teacher', {
        ...dto,
        selections: [...dto.selections, ...dto.selections],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const preview = await service.previewBank('school', 'teacher', {
      rows: bankRows,
    });
    db.recordImportRow.findMany.mockResolvedValue([
      {
        fingerprint: preview.rows[0].fingerprint,
        payloadHash: 'different',
        targetId: 'other',
      },
    ]);
    expect(
      (await service.previewBank('school', 'teacher', { rows: bankRows }))
        .rows[0].status,
    ).toBe('ERROR');
  });
});
