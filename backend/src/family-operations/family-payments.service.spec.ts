import { matching } from '../../test/matchers';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { isMarketplaceEnabled } from '../billing/mercadopago.client';
import { FamilyPaymentsService } from './family-payments.service';
import { FamilyPaymentDto } from './family-operations.dto';
jest.mock('../billing/mercadopago.client', () => ({
  isMarketplaceEnabled: jest.fn(),
}));
const query = <T>() => jest.fn<Promise<unknown>, [T]>();
const rows = <T>() => jest.fn<Promise<unknown[]>, [T]>();
function setup() {
  const db = {
    $transaction: jest.fn<
      Promise<unknown>,
      [(tx: Prisma.TransactionClient) => Promise<unknown>]
    >(),
    $queryRaw: jest.fn<Promise<unknown[]>, unknown[]>(),
    guardianLink: {
      findMany: rows<Prisma.GuardianLinkFindManyArgs>(),
      findUnique: query<Prisma.GuardianLinkFindUniqueArgs>(),
    },
    dojoMembership: {
      findUnique: query<Prisma.DojoMembershipFindUniqueArgs>(),
    },
    dojoPaymentAccount: {
      count: jest.fn<Promise<number>, [Prisma.DojoPaymentAccountCountArgs]>(),
    },
    ledgerEntry: {
      findMany: rows<Prisma.LedgerEntryFindManyArgs>(),
      findFirst: query<Prisma.LedgerEntryFindFirstArgs>(),
      create: query<Prisma.LedgerEntryCreateArgs>(),
      update: query<Prisma.LedgerEntryUpdateArgs>(),
    },
    familyLedgerAdjustment: {
      findMany: rows<Prisma.FamilyLedgerAdjustmentFindManyArgs>(),
      create: query<Prisma.FamilyLedgerAdjustmentCreateArgs>(),
    },
    feeMandate: {
      count: jest.fn<Promise<number>, [Prisma.FeeMandateCountArgs]>(),
    },
    feeCheckout: {
      count: jest.fn<Promise<number>, [Prisma.FeeCheckoutCountArgs]>(),
    },
    dojo: { findUniqueOrThrow: query<Prisma.DojoFindUniqueOrThrowArgs>() },
    feeAgreement: { findFirst: query<Prisma.FeeAgreementFindFirstArgs>() },
    studentFee: { upsert: query<Prisma.StudentFeeUpsertArgs>() },
    auditEvent: { create: query<Prisma.AuditEventCreateArgs>() },
  };
  db.$transaction.mockImplementation((fn) =>
    fn(db as unknown as Prisma.TransactionClient),
  );
  const link = {
    studentId: 'student',
    paymentResponsible: true,
    student: { id: 'student', name: 'Ana' },
    guardian: {
      id: 'guardian',
      name: 'Adulto',
      birthDate: new Date('1990-01-01'),
    },
  };
  const charge = {
    id: 'charge',
    studentId: 'student',
    kind: 'INCOME',
    status: 'PENDING',
    currency: 'CLP',
    parentChargeId: null,
    category: 'TUITION',
    title: 'Mensualidad',
    period: null,
    amountCents: 10000,
    dueOn: null,
    paymentParts: [],
    adjustmentHistory: [],
    checkouts: [],
  };
  db.guardianLink.findMany.mockResolvedValue([link]);
  db.guardianLink.findUnique.mockResolvedValue(link);
  db.dojoMembership.findUnique.mockResolvedValue({ role: 'STUDENT' });
  db.dojoPaymentAccount.count.mockResolvedValue(1);
  db.feeMandate.count.mockResolvedValue(0);
  db.feeCheckout.count.mockResolvedValue(0);
  db.ledgerEntry.findMany.mockResolvedValue([charge]);
  db.ledgerEntry.findFirst.mockResolvedValue(charge);
  db.ledgerEntry.create.mockResolvedValue({ id: 'part' });
  db.familyLedgerAdjustment.findMany.mockResolvedValue([]);
  db.dojo.findUniqueOrThrow.mockResolvedValue({ organizationId: 'org' });
  db.feeAgreement.findFirst.mockResolvedValue({ id: 'agreement' });
  const authz = {
    assertProfessorInDojo: jest
      .fn<Promise<void>, [string, string]>()
      .mockResolvedValue(undefined),
  };
  return {
    db,
    link,
    charge,
    authz,
    service: new FamilyPaymentsService(
      db as unknown as PrismaService,
      authz as unknown as AuthorizationService,
    ),
  };
}
describe('family payments: balances, manual allocations and replay safety', () => {
  let f: ReturnType<typeof setup>;
  beforeEach(() => {
    f = setup();
    jest.mocked(isMarketplaceEnabled).mockReturnValue(true);
  });
  const dto = (patch: Partial<FamilyPaymentDto> = {}): FamilyPaymentDto => ({
    requestId: 'request',
    kind: 'PAYMENT',
    method: 'CASH',
    reason: ' Abono familiar ',
    items: [
      { entryId: 'charge', amountCents: 4000, expectedAmountCents: 10000 },
    ],
    ...patch,
  });
  it('lists unique responsible adults in name order after school authorization', async () => {
    f.db.guardianLink.findMany.mockResolvedValue([
      { guardian: { id: 'b', name: 'Bea' } },
      { guardian: { id: 'a', name: 'Ana' } },
      { guardian: { id: 'b', name: 'Bea' } },
    ]);
    expect(await f.service.families('dojo', 'teacher')).toEqual([
      { id: 'a', name: 'Ana' },
      { id: 'b', name: 'Bea' },
    ]);
    f.authz.assertProfessorInDojo.mockRejectedValue(new ForbiddenException());
    await expect(f.service.families('other', 'teacher')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
  it('exposes family balances but rejects impersonation and skips minors or removed memberships', async () => {
    expect(
      await f.service.summary('dojo', 'guardian', 'guardian'),
    ).toMatchObject({
      balance: 10000,
      children: [
        {
          id: 'student',
          charges: [
            { canPayOnline: true, canAdjust: true, openCheckout: null },
          ],
        },
      ],
    });
    await expect(
      f.service.summary('dojo', 'guardian', 'stranger'),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.link.guardian.birthDate = new Date('2018-01-01');
    expect(
      (await f.service.summary('dojo', 'guardian', 'guardian')).children,
    ).toEqual([]);
    f.link.guardian.birthDate = new Date('1990-01-01');
    f.db.dojoMembership.findUnique.mockResolvedValue(null);
    expect(
      (await f.service.summary('dojo', 'guardian', 'teacher', true)).children,
    ).toEqual([]);
  });
  it('separates outstanding balances, payments and discounts without counting paid charges as debt', async () => {
    f.db.ledgerEntry.findMany.mockResolvedValue([
      {
        ...f.charge,
        paymentParts: [{ amountCents: 2500 }],
        adjustmentHistory: [
          {
            kind: 'DISCOUNT',
            amountCents: 1000,
            createdAt: new Date('2026-10-01'),
          },
          {
            kind: 'PAYMENT',
            amountCents: 2500,
            createdAt: new Date('2026-10-02'),
          },
        ],
      },
      { ...f.charge, id: 'paid', status: 'PAID', amountCents: 5000 },
    ]);
    expect(
      await f.service.summary('dojo', 'guardian', 'guardian'),
    ).toMatchObject({
      balance: 10000,
      children: [
        {
          charges: [
            { paidCents: 2500, discountCents: 1000 },
            { paidCents: 5000, canPayOnline: false },
          ],
        },
      ],
    });
  });
  it('offers only the same payer’s safe pending checkout and blocks overlapping payments', async () => {
    f.db.ledgerEntry.findMany.mockResolvedValue([
      {
        ...f.charge,
        checkouts: [
          {
            id: 'foreign',
            payerId: 'other',
            status: 'PENDING',
            checkoutUrl: 'https://provider.invalid/foreign',
          },
          {
            id: 'review',
            payerId: 'guardian',
            status: 'PENDING',
            checkoutUrl: 'https://provider.invalid/review',
            paymentStatus: 'requires_review',
          },
          {
            id: 'own',
            groupId: 'group',
            payerId: 'guardian',
            status: 'PENDING',
            checkoutUrl: 'https://provider.invalid/pay',
            paymentStatus: 'pending',
          },
        ],
      },
    ]);
    expect(
      await f.service.summary('dojo', 'guardian', 'guardian'),
    ).toMatchObject({
      children: [
        {
          charges: [
            {
              canPayOnline: false,
              canAdjust: false,
              openCheckout: {
                id: 'group',
                url: 'https://provider.invalid/pay',
              },
            },
          ],
        },
      ],
    });
    f.link.paymentResponsible = false;
    expect(
      await f.service.summary('dojo', 'guardian', 'guardian'),
    ).toMatchObject({
      children: [{ charges: [{ canPayOnline: false, openCheckout: null }] }],
    });
  });
  it('disables online checkout without marketplace/account configuration and for active mandates', async () => {
    jest.mocked(isMarketplaceEnabled).mockReturnValue(false);
    expect(
      await f.service.summary('dojo', 'guardian', 'guardian'),
    ).toMatchObject({ children: [{ charges: [{ canPayOnline: false }] }] });
    jest.mocked(isMarketplaceEnabled).mockReturnValue(true);
    f.db.dojoPaymentAccount.count.mockResolvedValue(0);
    expect(
      await f.service.summary('dojo', 'guardian', 'guardian'),
    ).toMatchObject({ children: [{ charges: [{ canPayOnline: false }] }] });
    f.db.dojoPaymentAccount.count.mockResolvedValue(1);
    f.db.feeMandate.count.mockResolvedValue(1);
    f.db.ledgerEntry.findMany.mockResolvedValue([
      { ...f.charge, period: '2026-10' },
    ]);
    expect(
      await f.service.summary('dojo', 'guardian', 'guardian'),
    ).toMatchObject({
      children: [{ charges: [{ canPayOnline: false, canAdjust: false }] }],
    });
  });
  it('registers a partial cash payment as one paid child entry and reduces only the outstanding balance', async () => {
    expect(
      await f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).toEqual({ received: true });
    expect(f.db.ledgerEntry.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        status: 'PAID',
        amountCents: 4000,
        parentChargeId: 'charge',
        note: 'Efectivo · Abono familiar',
      }),
    });
    expect(f.db.ledgerEntry.update).toHaveBeenCalledWith({
      where: { id: 'charge' },
      data: matching.objectContaining({
        amountCents: 6000,
        status: 'PENDING',
        paidOn: null,
      }),
    });
    expect(f.db.familyLedgerAdjustment.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        paymentEntryId: 'part',
        requestId: 'request',
      }),
    });
    expect(f.db.auditEvent.create).toHaveBeenCalledTimes(1);
  });
  it('settles a full transfer without creating a second paid income entry', async () => {
    await f.service.register(
      'dojo',
      'guardian',
      'teacher',
      dto({
        method: 'TRANSFER',
        items: [
          { entryId: 'charge', amountCents: 10000, expectedAmountCents: 10000 },
        ],
      }),
    );
    expect(f.db.ledgerEntry.create).not.toHaveBeenCalled();
    expect(f.db.ledgerEntry.update).toHaveBeenCalledWith({
      where: { id: 'charge' },
      data: matching.objectContaining({ status: 'PAID', amountCents: 10000 }),
    });
    expect(f.db.familyLedgerAdjustment.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        paymentEntryId: 'charge',
        reason: 'Transferencia · Abono familiar',
      }),
    });
  });
  it.each([4000, 10000])(
    'applies a discount of %s without inventing a cash income',
    async (amount) => {
      await f.service.register(
        'dojo',
        'guardian',
        'teacher',
        dto({
          kind: 'DISCOUNT',
          method: undefined,
          items: [
            {
              entryId: 'charge',
              amountCents: amount,
              expectedAmountCents: 10000,
            },
          ],
        }),
      );
      expect(f.db.ledgerEntry.create).not.toHaveBeenCalled();
      expect(f.db.familyLedgerAdjustment.create).toHaveBeenCalledWith({
        data: matching.objectContaining({
          kind: 'DISCOUNT',
          paymentEntryId: null,
        }),
      });
      expect(f.db.ledgerEntry.update).toHaveBeenCalledWith({
        where: { id: 'charge' },
        data: matching.objectContaining({
          amountCents: 10000 - amount,
          status: amount === 10000 ? 'PAID' : 'PENDING',
        }),
      });
    },
  );
  it('acknowledges the identical retry but rejects a reused request across actors or amounts', async () => {
    const prior = {
      actorId: 'teacher',
      guardianId: 'guardian',
      entry: { dojoId: 'dojo' },
      kind: 'PAYMENT',
      reason: 'Efectivo · Abono familiar',
      entryId: 'charge',
      amountCents: 4000,
    };
    f.db.familyLedgerAdjustment.findMany.mockResolvedValue([prior]);
    expect(
      await f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).toEqual({ received: true });
    expect(f.db.ledgerEntry.update).not.toHaveBeenCalled();
    await expect(
      f.service.register('dojo', 'guardian', 'other', dto()),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      f.service.register(
        'dojo',
        'guardian',
        'teacher',
        dto({
          items: [
            {
              entryId: 'charge',
              amountCents: 3000,
              expectedAmountCents: 10000,
            },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects duplicated allocations, missing payment method and blank reasons before opening a transaction', async () => {
    await expect(
      f.service.register('dojo', 'guardian', 'teacher', dto({ reason: ' ' })),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      f.service.register(
        'dojo',
        'guardian',
        'teacher',
        dto({ method: undefined }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      f.service.register(
        'dojo',
        'guardian',
        'teacher',
        dto({ items: [dto().items[0], dto().items[0]] }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.db.$transaction).not.toHaveBeenCalled();
  });
  it.each([
    null,
    { studentId: null },
    { kind: 'EXPENSE' },
    { status: 'PAID' },
    { currency: 'USD' },
    { parentChargeId: 'parent' },
  ])('rejects unavailable or non-charge entries (%s)', async (patch) => {
    f.db.ledgerEntry.findFirst.mockResolvedValue(
      patch === null ? null : { ...f.charge, ...patch },
    );
    await expect(
      f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.db.ledgerEntry.update).not.toHaveBeenCalled();
  });
  it('rechecks adult responsibility and enrollment, then rejects stale balances or overpayment', async () => {
    f.link.paymentResponsible = false;
    await expect(
      f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.link.paymentResponsible = true;
    f.link.guardian.birthDate = new Date('2018-01-01');
    await expect(
      f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.link.guardian.birthDate = new Date('1990-01-01');
    f.db.dojoMembership.findUnique.mockResolvedValue(null);
    await expect(
      f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.db.dojoMembership.findUnique.mockResolvedValue({ role: 'STUDENT' });
    await expect(
      f.service.register(
        'dojo',
        'guardian',
        'teacher',
        dto({
          items: [
            {
              entryId: 'charge',
              amountCents: 11000,
              expectedAmountCents: 10000,
            },
          ],
        }),
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    f.charge.amountCents = 9000;
    await expect(
      f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(f.db.ledgerEntry.update).not.toHaveBeenCalled();
  });
  it('requires reconciling online attempts and cancelling mandates before manual allocation', async () => {
    f.db.feeCheckout.count.mockResolvedValue(1);
    await expect(
      f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.db.feeCheckout.count.mockResolvedValue(0);
    f.db.ledgerEntry.findFirst.mockResolvedValue({
      ...f.charge,
      period: '2026-10',
    });
    f.db.feeMandate.count.mockResolvedValue(1);
    await expect(
      f.service.register('dojo', 'guardian', 'teacher', dto()),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f.db.ledgerEntry.update).not.toHaveBeenCalled();
  });
  it('applies a family agreement to future charges of currently enrolled children', async () => {
    expect(
      await f.service.agreement('dojo', 'guardian', 'teacher', {
        agreementId: 'agreement',
      }),
    ).toEqual({ count: 1 });
    expect(f.db.studentFee.upsert).toHaveBeenCalledWith(
      matching.objectContaining({ update: { agreementId: 'agreement' } }),
    );
    expect(f.db.ledgerEntry.update).not.toHaveBeenCalled();
    expect(
      await f.service.agreement('dojo', 'guardian', 'teacher', {
        agreementId: null,
      }),
    ).toEqual({ count: 1 });
  });
  it('rejects missing/foreign agreements, families without eligible children and active mandates', async () => {
    await expect(
      f.service.agreement('dojo', 'guardian', 'teacher', {}),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.db.feeAgreement.findFirst.mockResolvedValueOnce(null);
    await expect(
      f.service.agreement('dojo', 'guardian', 'teacher', {
        agreementId: 'other',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.db.feeMandate.count.mockResolvedValue(1);
    await expect(
      f.service.agreement('dojo', 'guardian', 'teacher', { agreementId: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.db.feeMandate.count.mockResolvedValue(0);
    f.link.guardian.birthDate = new Date('2018-01-01');
    await expect(
      f.service.agreement('dojo', 'guardian', 'teacher', { agreementId: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
    f.link.guardian.birthDate = new Date('1990-01-01');
    f.db.dojoMembership.findUnique.mockResolvedValue(null);
    await expect(
      f.service.agreement('dojo', 'guardian', 'teacher', { agreementId: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it('includes bank allocations in family history without counting the receipt twice', async () => {
    f.db.ledgerEntry.findMany.mockResolvedValue([
      {
        ...f.charge,
        amountCents: 6000,
        paymentParts: [{ amountCents: 4000 }],
        bankAllocations: [
          { line: 2, amountCents: 4000, createdAt: new Date('2026-10-01') },
        ],
      },
    ]);
    const result = await f.service.summary('dojo', 'guardian', 'guardian');
    expect(result.children[0].charges[0]).toMatchObject({
      paidCents: 4000,
      amountCents: 6000,
      history: [
        {
          kind: 'PAYMENT',
          amountCents: 4000,
          reason: 'Abono bancario conciliado · fila 2',
        },
      ],
    });
  });
});
