import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  FeePaymentProvider,
  PaymentStatus,
  type FeeCheckout,
} from '@prisma/client';
import { matching } from '../../test/matchers';
import { FamilyAccessService } from '../authorization/family-access.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { encryptSecret } from '../auth/mfa.service';
import {
  MercadoPagoClient,
  type MpPayment,
} from '../billing/mercadopago.client';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FeePaymentsService } from './fee-payments.service';

function checkout(overrides: Partial<FeeCheckout> = {}): FeeCheckout {
  return {
    id: 'root',
    groupId: 'root',
    groupTotalCents: 30000,
    dojoId: 'dojo',
    entryId: 'entry-a',
    payerId: 'adult',
    provider: FeePaymentProvider.MERCADOPAGO,
    status: PaymentStatus.PENDING,
    amountCents: 10000,
    feeCents: 100,
    checkoutUrl: 'https://www.mercadopago.cl/checkout/qa',
    preferenceId: 'pref',
    paymentId: null,
    paymentStatus: null,
    testMode: false,
    tuuAccountId: null,
    tuuSecret: null,
    callbackAt: null,
    reconciledAt: null,
    financeSnapshot: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}
const payment = (overrides: Partial<MpPayment> = {}): MpPayment => ({
  id: 'payment-1',
  status: 'approved',
  external_reference: 'root',
  transaction_amount: 30000,
  currency_id: 'CLP',
  date_approved: '2026-10-23T01:30:00Z',
  ...overrides,
});

describe('Family fee payments and reconciliation', () => {
  let service: FeePaymentsService;
  let allocations: FeeCheckout[];
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    marketplaceFeeSetting: { findUnique: jest.fn() },
    ledgerEntry: {
      findFirst: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    guardianLink: { findUnique: jest.fn() },
    dojoMembership: { findUnique: jest.fn() },
    feeMandate: { count: jest.fn() },
    user: { findUnique: jest.fn() },
    feeCheckout: {
      fields: { groupId: 'groupId-field-reference' },
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    dojoPaymentAccount: { findUnique: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const mp = {
    createPreference: jest.fn(),
    findPayments: jest.fn(),
    getPayment: jest.fn(),
    getPreference: jest.fn(),
    expirePreference: jest.fn(),
  };
  const originalEnv = {
    client: process.env.MP_CLIENT_ID,
    secret: process.env.MP_CLIENT_SECRET,
    fee: process.env.MP_MARKETPLACE_FEE_PERCENT,
  };
  beforeEach(async () => {
    jest.resetAllMocks();
    process.env.MP_CLIENT_ID = 'qa-client';
    process.env.MP_CLIENT_SECRET = 'qa-secret';
    delete process.env.MP_MARKETPLACE_FEE_PERCENT;
    allocations = [
      checkout(),
      checkout({
        id: 'child',
        entryId: 'entry-b',
        amountCents: 20000,
        feeCents: 200,
      }),
    ];
    prisma.$transaction.mockImplementation(
      (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.dojoPaymentAccount.findUnique.mockResolvedValue({
      accessToken: encryptSecret('qa-seller'),
      expiresAt: new Date(Date.now() + 120 * 86400000),
    });
    prisma.guardianLink.findUnique.mockResolvedValue({
      paymentResponsible: true,
      guardian: { birthDate: new Date('1990-01-01') },
    });
    prisma.dojoMembership.findUnique.mockResolvedValue({ role: 'STUDENT' });
    prisma.feeMandate.count.mockResolvedValue(0);
    prisma.ledgerEntry.findFirst.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Promise.resolve({
          id: where.id,
          studentId: 'student',
          title: 'Cuota QA',
          amountCents: where.id === 'entry-a' ? 10000 : 20000,
          currency: 'CLP',
        }),
    );
    prisma.ledgerEntry.findUniqueOrThrow.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Promise.resolve({
          id: where.id,
          status: 'PENDING',
          amountCents: where.id === 'entry-a' ? 10000 : 20000,
          currency: 'CLP',
        }),
    );
    prisma.feeCheckout.findMany.mockResolvedValue([]);
    prisma.feeCheckout.findFirst.mockResolvedValue(checkout());
    prisma.feeCheckout.update.mockImplementation(
      ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<FeeCheckout>;
      }) => {
        const current = allocations.find((c) => c.id === where.id)!;
        Object.assign(current, data);
        return Promise.resolve({ ...current });
      },
    );
    prisma.feeCheckout.updateMany.mockImplementation(
      ({ data }: { data: Partial<FeeCheckout> }) => {
        allocations.forEach((c) => Object.assign(c, data));
        return Promise.resolve({ count: allocations.length });
      },
    );
    prisma.feeCheckout.create.mockImplementation(
      ({ data }: { data: Partial<FeeCheckout> }) =>
        Promise.resolve(checkout(data)),
    );
    prisma.user.findUnique.mockResolvedValue({ email: 'adult@example.test' });
    mp.createPreference.mockResolvedValue({
      id: 'pref',
      init_point: 'https://www.mercadopago.cl/checkout/qa',
    });
    mp.findPayments.mockResolvedValue([]);
    mp.getPreference.mockResolvedValue({
      id: 'pref',
      external_reference: 'root',
      expires: true,
      expiration_date_to: new Date(Date.now() - 60 * 60000).toISOString(),
    });
    const module = await Test.createTestingModule({
      providers: [
        FeePaymentsService,
        FamilyAccessService,
        { provide: AuthorizationService, useValue: {} },
        { provide: PrismaService, useValue: prisma },
        { provide: MercadoPagoClient, useValue: mp },
        { provide: MailService, useValue: { send: jest.fn() } },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    }).compile();
    service = module.get(FeePaymentsService);
  });
  afterAll(() => {
    for (const [name, value] of Object.entries({
      MP_CLIENT_ID: originalEnv.client,
      MP_CLIENT_SECRET: originalEnv.secret,
      MP_MARKETPLACE_FEE_PERCENT: originalEnv.fee,
    })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  it('returns the paid allocations scoped to the family operation and payer', async () => {
    prisma.feeCheckout.findUnique.mockResolvedValue({
      ...checkout({ status: PaymentStatus.PAID, paymentStatus: 'approved' }),
      entry: { studentId: 'student', title: 'Cuota QA', period: null },
    });
    prisma.feeCheckout.findMany.mockResolvedValue([
      {
        id: 'root',
        amountCents: 10000,
        entry: { title: 'Cuota QA', student: { name: 'Ana' } },
      },
      {
        id: 'child',
        amountCents: 20000,
        entry: { title: 'Cuota QA', student: { name: 'Tomás' } },
      },
    ]);
    const result = await service.sync('root', 'adult');
    expect(result).toMatchObject({
      familySummaryDojoId: 'dojo',
      allocations: [
        { studentName: 'Ana', amountCents: 10000 },
        { studentName: 'Tomás', amountCents: 20000 },
      ],
    });
    expect(prisma.feeCheckout.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: { groupId: 'root', payerId: 'adult', dojoId: 'dojo' },
      }),
    );
  });
  describe('family checkout', () => {
    it.each(
      [
        [],
        ['entry-a', 'entry-a'],
        Array.from({ length: 31 }, (_, i) => `entry-${i}`),
      ].map((ids) => ({ ids })),
    )(
      'rejects empty, duplicate or oversized selections (%#)',
      async ({ ids }) => {
        await expect(
          service.startFamilyCheckout('dojo', 'adult', ids),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(mp.createPreference).not.toHaveBeenCalled();
        expect(prisma.feeCheckout.create).not.toHaveBeenCalled();
      },
    );
    it('allocates one exact total and marketplace commission in stable entry order', async () => {
      process.env.MP_MARKETPLACE_FEE_PERCENT = '1';
      await expect(
        service.startFamilyCheckout('dojo', 'adult', ['entry-b', 'entry-a']),
      ).resolves.toEqual({ url: 'https://www.mercadopago.cl/checkout/qa' });
      const rows = prisma.feeCheckout.create.mock.calls.map(
        ([arg]: [{ data: Partial<FeeCheckout> }]) => arg.data,
      );
      expect(rows.map((c) => c.entryId)).toEqual(['entry-a', 'entry-b']);
      expect(rows.map((c) => c.feeCents)).toEqual([100, 200]);
      expect(new Set(rows.map((c) => c.groupId)).size).toBe(1);
      expect(rows[0].id).toBe(rows[0].groupId);
      expect(
        rows.every((c) => c.groupTotalCents === 30000 && c.payerId === 'adult'),
      ).toBe(true);
      expect(mp.createPreference).toHaveBeenCalledWith(
        'qa-seller',
        matching.objectContaining({
          external_reference: rows[0].groupId,
          marketplace_fee: 300,
          items: matching.arrayContaining([
            matching.objectContaining({ id: 'entry-a', unit_price: 10000 }),
            matching.objectContaining({ id: 'entry-b', unit_price: 20000 }),
          ]),
        }),
      );
    });
    it('creates a grouped payment at the default zero platform commission', async () => {
      await service.startFamilyCheckout('dojo', 'adult', [
        'entry-b',
        'entry-a',
      ]);
      const rows = prisma.feeCheckout.create.mock.calls.map(
        ([arg]: [{ data: Partial<FeeCheckout> }]) => arg.data,
      );
      expect(rows.map((row) => row.feeCents)).toEqual([0, 0]);
      expect(mp.createPreference).toHaveBeenCalledWith(
        'qa-seller',
        matching.objectContaining({ marketplace_fee: 0 }),
      );
    });
    it.each([
      null,
      { studentId: 'student', currency: 'USD', amountCents: 10 },
      { studentId: 'student', currency: 'CLP', amountCents: 0 },
    ])(
      'refuses unavailable, foreign-currency or invalid charges (%#)',
      async (entry) => {
        prisma.ledgerEntry.findFirst.mockResolvedValue(entry);
        await expect(
          service.startFamilyCheckout('dojo', 'adult', ['entry-a']),
        ).rejects.toThrow('ya no está disponible');
        expect(prisma.feeCheckout.create).not.toHaveBeenCalled();
      },
    );
    it.each([
      null,
      {
        paymentResponsible: false,
        guardian: { birthDate: new Date('1990-01-01') },
      },
      {
        paymentResponsible: true,
        guardian: { birthDate: new Date('2020-01-01') },
      },
    ])('requires the responsible adult guardian (%#)', async (link) => {
      prisma.guardianLink.findUnique.mockResolvedValue(link);
      await expect(
        service.startFamilyCheckout('dojo', 'adult', ['entry-a']),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mp.createPreference).not.toHaveBeenCalled();
    });
    it('rechecks current school membership before accepting a family payment', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue(null);
      await expect(
        service.startFamilyCheckout('dojo', 'adult', ['entry-a']),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.feeCheckout.create).not.toHaveBeenCalled();
    });
    it('prevents a second payment for a monthly fee with an active mandate', async () => {
      prisma.ledgerEntry.findFirst.mockResolvedValue({
        id: 'entry-a',
        studentId: 'student',
        amountCents: 10000,
        currency: 'CLP',
        period: '2026-10',
      });
      prisma.feeMandate.count.mockResolvedValue(1);
      await expect(
        service.startFamilyCheckout('dojo', 'adult', ['entry-a']),
      ).rejects.toThrow('cobro automático activo');
      expect(prisma.feeCheckout.create).not.toHaveBeenCalled();
    });
    it('reuses an exact pending family selection without contacting the provider again', async () => {
      prisma.feeCheckout.findMany.mockResolvedValue(allocations);
      prisma.feeCheckout.count.mockResolvedValue(2);
      await expect(
        service.startFamilyCheckout('dojo', 'adult', ['entry-a', 'entry-b']),
      ).resolves.toHaveProperty('url');
      expect(mp.createPreference).not.toHaveBeenCalled();
      expect(prisma.feeCheckout.create).not.toHaveBeenCalled();
    });
    it.each(['partial', 'other payer', 'uncertain', 'unready'])(
      'does not reuse an incompatible pending attempt: %s',
      async (reason) => {
        if (reason === 'other payer') allocations[0].payerId = 'another-adult';
        if (reason === 'uncertain')
          allocations[0].status = PaymentStatus.FAILED;
        if (reason === 'unready') allocations[0].checkoutUrl = null;
        prisma.feeCheckout.findMany.mockResolvedValue(
          reason === 'partial' ? allocations.slice(0, 1) : allocations,
        );
        prisma.feeCheckout.count.mockResolvedValue(2);
        await expect(
          service.startFamilyCheckout('dojo', 'adult', ['entry-a', 'entry-b']),
        ).rejects.toThrow('intento de pago por confirmar');
        expect(mp.createPreference).not.toHaveBeenCalled();
      },
    );
    it('keeps the entire reservation protected after an ambiguous provider timeout', async () => {
      mp.createPreference.mockRejectedValue(new Error('Provider timeout'));
      await expect(
        service.startFamilyCheckout('dojo', 'adult', ['entry-a', 'entry-b']),
      ).rejects.toThrow('Provider timeout');
      expect(prisma.feeCheckout.updateMany).toHaveBeenCalledWith({
        where: { groupId: matching.any(String) },
        data: { paymentStatus: 'requires_review' },
      });
      expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
    });
    it('rejects an excessive total before reserving or contacting the provider', async () => {
      prisma.ledgerEntry.findFirst.mockResolvedValue({
        id: 'entry-a',
        studentId: 'student',
        title: 'QA',
        amountCents: 10000001,
        currency: 'CLP',
      });
      await expect(
        service.startFamilyCheckout('dojo', 'adult', ['entry-a']),
      ).rejects.toThrow('máximo permitido');
      expect(prisma.feeCheckout.create).not.toHaveBeenCalled();
    });
  });

  describe('family settlement', () => {
    beforeEach(() =>
      prisma.feeCheckout.findMany.mockImplementation(() =>
        Promise.resolve(allocations),
      ),
    );
    it('settles all allocations atomically and ignores duplicate approvals', async () => {
      await service.applyPayment(allocations[0], payment());
      expect(prisma.ledgerEntry.update).toHaveBeenCalledTimes(2);
      expect(prisma.ledgerEntry.update).toHaveBeenCalledWith({
        where: { id: 'entry-a' },
        data: { status: 'PAID', paidOn: new Date('2026-10-22T12:00:00Z') },
      });
      await service.applyPayment(allocations[0], payment());
      expect(prisma.ledgerEntry.update).toHaveBeenCalledTimes(2);
      expect(allocations.every((c) => c.status === 'PAID')).toBe(true);
    });
    it.each([
      { external_reference: 'another' },
      { transaction_amount: 29999 },
      { currency_id: 'USD' },
    ])('never settles a mismatching provider payment (%j)', async (patch) => {
      const result = service.applyPayment(allocations[0], payment(patch));
      if (patch.external_reference) await expect(result).resolves.toBeNull();
      else await expect(result).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
    });
    it.each(['changed amount', 'already paid', 'reconciled'])(
      'preserves every debt for review when one allocation has %s',
      async (reason) => {
        if (reason === 'reconciled') allocations[1].reconciledAt = new Date();
        else
          prisma.ledgerEntry.findUniqueOrThrow.mockResolvedValue({
            status: reason === 'already paid' ? 'PAID' : 'PENDING',
            amountCents: 1,
            currency: 'CLP',
          });
        await service.applyPayment(allocations[0], payment());
        expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
        expect(
          allocations.every(
            (c) => c.paymentStatus === 'completed_requires_review',
          ),
        ).toBe(true);
        expect(prisma.auditEvent.create).toHaveBeenCalledWith(
          matching.objectContaining({
            data: matching.objectContaining({
              action: 'family.checkout.review',
            }),
          }),
        );
      },
    );
    it('records another approved payment for review without settling twice', async () => {
      await service.applyPayment(allocations[0], payment());
      await service.applyPayment(allocations[0], payment({ id: 'payment-2' }));
      expect(prisma.ledgerEntry.update).toHaveBeenCalledTimes(2);
      expect(allocations[0].paymentId).toBe('payment-1');
      expect(allocations[0].paymentStatus).toBe('completed_requires_review');
    });
    it.each(['pending', 'rejected'])(
      'a late %s callback cannot reverse a completed payment',
      async (status) => {
        await service.applyPayment(allocations[0], payment());
        await service.applyPayment(allocations[0], payment({ status }));
        expect(allocations.every((c) => c.status === 'PAID')).toBe(true);
        expect(prisma.ledgerEntry.update).toHaveBeenCalledTimes(2);
      },
    );
    it.each(['refunded', 'charged_back'])(
      'keeps %s for review without recreating family debts',
      async (status) => {
        await service.applyPayment(allocations[0], payment());
        await service.applyPayment(allocations[0], payment({ status }));
        expect(prisma.ledgerEntry.update).toHaveBeenCalledTimes(2);
        expect(
          allocations.every(
            (c) =>
              c.status === 'PAID' &&
              c.paymentStatus === 'completed_requires_review',
          ),
        ).toBe(true);
      },
    );
  });

  describe('reconciliation', () => {
    it('lists only independent attempts and family roots, scoped to the school', async () => {
      prisma.feeCheckout.findMany.mockResolvedValue([
        { ...checkout(), entry: { title: 'First charge' } },
        { ...checkout({ id: 'child' }), entry: { title: 'Child allocation' } },
        {
          ...checkout({
            id: 'single',
            groupId: null,
            groupTotalCents: null,
            preferenceId: null,
            provider: FeePaymentProvider.TUU,
          }),
          entry: { title: 'Separate charge' },
        },
      ]);
      const result = await service.reconciliationList('dojo');
      expect(result.map((row) => row.id)).toEqual(['root', 'single']);
      expect(result[0]).toMatchObject({
        title: 'Pago conjunto de la familia',
        amountCents: 30000,
        canCloseLink: true,
        provider: 'Mercado Pago',
      });
      expect(result[1]).toMatchObject({
        title: 'Separate charge',
        amountCents: 10000,
        canCloseLink: false,
        provider: 'Pago en línea',
      });
      expect(prisma.feeCheckout.findMany).toHaveBeenCalledWith(
        matching.objectContaining({
          where: matching.objectContaining({
            dojoId: 'dojo',
            testMode: false,
            reconciledAt: null,
          }),
          take: 100,
        }),
      );
    });
    it('reports an unknown checkout without contacting the provider', async () => {
      prisma.feeCheckout.findFirst.mockResolvedValue(null);
      await expect(
        service.reconcile('dojo', 'missing', 'teacher'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mp.findPayments).not.toHaveBeenCalled();
    });
    it('scopes lookups to the school and refuses child allocations', async () => {
      prisma.feeCheckout.findFirst.mockResolvedValue(checkout({ id: 'child' }));
      await expect(
        service.reconcile('dojo', 'child', 'teacher'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.feeCheckout.findFirst).toHaveBeenCalledWith({
        where: { id: 'child', dojoId: 'dojo', testMode: false },
      });
      expect(mp.findPayments).not.toHaveBeenCalled();
    });
    it('applies all matching approvals and reversals instead of trusting a later rejected retry', async () => {
      const apply = jest.spyOn(service, 'applyPayment').mockResolvedValue(null);
      const approved = payment(),
        refunded = payment({ id: 'refund', status: 'refunded' });
      mp.findPayments.mockResolvedValue([
        payment({ id: 'rejected', status: 'rejected' }),
        approved,
        refunded,
        payment({ external_reference: 'another-school' }),
      ]);
      await service.reconcile('dojo', 'root', 'teacher');
      expect(apply).toHaveBeenCalledTimes(2);
      expect(apply).toHaveBeenNthCalledWith(
        1,
        matching.objectContaining({ id: 'root' }),
        approved,
      );
      expect(apply).toHaveBeenNthCalledWith(
        2,
        matching.objectContaining({ id: 'root' }),
        refunded,
      );
      expect(prisma.feeCheckout.updateMany).not.toHaveBeenCalled();
    });
    it('keeps Tuu attempts protected for provider review', async () => {
      prisma.feeCheckout.findFirst.mockResolvedValue(
        checkout({ provider: FeePaymentProvider.TUU }),
      );
      await expect(
        service.reconcile('dojo', 'root', 'teacher'),
      ).resolves.toMatchObject({
        message: matching.stringContaining('revisión con el proveedor'),
      });
      expect(mp.findPayments).not.toHaveBeenCalled();
    });
    it.each(['pending', 'in_process', 'authorized'])(
      'does not release a reservation while a payment is %s',
      async (status) => {
        mp.findPayments.mockResolvedValue([payment({ status })]);
        await service.reconcile('dojo', 'root', 'teacher');
        expect(prisma.feeCheckout.updateMany).not.toHaveBeenCalled();
        expect(mp.getPreference).not.toHaveBeenCalled();
      },
    );
    it('keeps an attempt without a confirmed provider link protected', async () => {
      prisma.feeCheckout.findFirst.mockResolvedValue(
        checkout({ preferenceId: null }),
      );
      await service.reconcile('dojo', 'root', 'teacher');
      expect(prisma.feeCheckout.updateMany).not.toHaveBeenCalled();
    });
    it.each(['recently expired', 'foreign reference', 'not expiring'])(
      'does not release an unverified expiration: %s',
      async (reason) => {
        mp.getPreference.mockResolvedValue({
          external_reference: reason === 'foreign reference' ? 'other' : 'root',
          expires: reason !== 'not expiring',
          expiration_date_to: new Date(
            Date.now() - (reason === 'recently expired' ? 5 : 60) * 60000,
          ).toISOString(),
        });
        await service.reconcile('dojo', 'root', 'teacher', true);
        expect(mp.expirePreference).toHaveBeenCalledWith('qa-seller', 'pref');
        expect(prisma.feeCheckout.updateMany).not.toHaveBeenCalled();
      },
    );
    it('only releases a verified expired link and preserves an audit trail', async () => {
      prisma.feeCheckout.findMany.mockResolvedValue(allocations);
      await service.reconcile('dojo', 'root', 'teacher');
      expect(prisma.feeCheckout.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['root', 'child'] } },
        data: {
          status: 'FAILED',
          paymentStatus: 'closed_without_payment',
          reconciledAt: matching.any(Date),
        },
      });
      expect(prisma.auditEvent.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            actorId: 'teacher',
            action: 'payment.reconciled',
          }),
        }),
      );
      expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
    });
    it.each(['PAID', 'in_process', 'completed_requires_review'])(
      'rechecks %s under the database lock before releasing the link',
      async (state) => {
        allocations[0] = checkout(
          state === 'PAID'
            ? { status: PaymentStatus.PAID }
            : { paymentStatus: state },
        );
        prisma.feeCheckout.findMany.mockResolvedValue(allocations);
        await expect(
          service.reconcile('dojo', 'root', 'teacher'),
        ).rejects.toThrow('El intento cambió');
        expect(prisma.feeCheckout.updateMany).not.toHaveBeenCalled();
      },
    );
  });
});
