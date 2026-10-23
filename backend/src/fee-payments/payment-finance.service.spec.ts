import { matching } from '../../test/matchers';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FeePaymentsService } from './fee-payments.service';
import { PaymentFinanceService } from './payment-finance.service';

describe('PaymentFinanceService', () => {
  const base = {
    id: 'single',
    groupId: null as string | null,
    groupTotalCents: null as number | null,
    amountCents: 30000,
    feeCents: 300,
    createdAt: new Date('2026-10-15T12:00:00Z'),
    status: 'PAID',
    paymentId: 'mp-id',
    financeSnapshot: null as Record<string, unknown> | null,
    dojo: { name: 'Escuela' },
    entry: { title: 'Mensualidad' },
  };
  const row = (fields: Partial<typeof base> = {}) => ({ ...base, ...fields });
  const findMany = jest.fn<Promise<Array<typeof base>>, [unknown]>();
  const findFirst = jest.fn<Promise<unknown>, [unknown]>();
  const refreshFinance = jest.fn<Promise<void>, [unknown]>();
  const service = new PaymentFinanceService(
    { feeCheckout: { findMany, findFirst } } as unknown as PrismaService,
    { refreshFinance } as unknown as FeePaymentsService,
  );
  beforeEach(() => {
    jest.clearAllMocks();
    findMany.mockResolvedValue([]);
  });

  it('rejects invalid reporting months before querying data', async () => {
    await expect(service.report('2026-13')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(findMany).not.toHaveBeenCalled();
  });
  it('sums confirmed real money and reports missing refund information', async () => {
    findMany.mockResolvedValue([
      row({
        financeSnapshot: {
          status: 'approved',
          dojirappCharged: 300,
          dojirappReturned: 0,
          mercadoPagoFee: 800,
          schoolNet: 28900,
          refunded: 0,
        },
      }),
      row({
        id: 'refund',
        financeSnapshot: { status: 'refunded', refunded: 30000 },
      }),
    ]);
    const report = await service.report('2026-10', 'school');
    expect(report.summary).toEqual({
      expected: 600,
      charged: 300,
      returned: 0,
      unconfirmed: 1,
      refundUnknown: 1,
    });
    expect(report.items[0].schoolNet).toBe(28900);
    expect(findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({ dojoId: 'school' }),
      }),
    );
  });
  it('counts a family payment once while adding the allocations fee', async () => {
    findMany.mockResolvedValue([
      row({ id: 'root', groupId: 'root', groupTotalCents: 60000 }),
      row({ id: 'child', groupId: 'root' }),
    ]);
    const report = await service.report('2026-10');
    expect(report.count).toBe(1);
    expect(report.items[0]).toMatchObject({
      gross: 60000,
      expected: 600,
      title: 'Pago familiar conjunto',
    });
  });
  it('does not treat pending, simulated or invalid provider values as confirmed income', async () => {
    findMany.mockResolvedValue([
      row({
        id: 'invalid',
        financeSnapshot: {
          status: 'approved',
          dojirappCharged: -1,
          dojirappReturned: '300',
          mercadoPagoFee: Number.NaN,
        },
      }),
      row({
        id: 'pending',
        financeSnapshot: { status: 'pending', dojirappCharged: 300 },
      }),
      row({
        id: 'simulation',
        financeSnapshot: {
          liveMode: false,
          status: 'approved',
          dojirappCharged: 300,
        },
      }),
      row({
        id: 'previous-month',
        createdAt: new Date('2026-10-01T00:00:00Z'),
      }),
    ]);
    const report = await service.report('2026-10');
    expect(report.count).toBe(3);
    expect(report.summary).toMatchObject({
      expected: 600,
      charged: 0,
      returned: 0,
      unconfirmed: 2,
    });
    expect(report.items[0]).toMatchObject({
      charged: null,
      returned: null,
      mercadoPagoFee: null,
    });
  });
  it('rejects refreshing a missing payment or a non-root allocation', async () => {
    for (const checkout of [
      null,
      { paymentId: null },
      { id: 'child', groupId: 'root', paymentId: 'mp' },
    ]) {
      findFirst.mockResolvedValue(checkout);
      await expect(service.refresh('child', 'school')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    }
    expect(refreshFinance).not.toHaveBeenCalled();
  });
  it('refreshes only the selected payment in the requested school', async () => {
    const checkout = row();
    findFirst.mockResolvedValue(checkout);
    await expect(service.refresh('single', 'school')).resolves.toEqual({
      ok: true,
    });
    expect(refreshFinance).toHaveBeenCalledWith(checkout);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        id: 'single',
        dojoId: 'school',
        provider: 'MERCADOPAGO',
        testMode: false,
      },
    });
  });
});
