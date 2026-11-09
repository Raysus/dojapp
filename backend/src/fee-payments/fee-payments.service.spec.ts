import { matching } from '../../test/matchers';
import { FamilyAccessService } from '../authorization/family-access.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  DojoRole,
  LedgerStatus,
  PaymentStatus,
  FeePaymentProvider,
  LedgerKind,
} from '@prisma/client';
import { encryptSecret } from '../auth/mfa.service';
import { MercadoPagoClient } from '../billing/mercadopago.client';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FeePaymentsService } from './fee-payments.service';
import { readMarketplaceFeePercent } from './fee-payment-settings';
import { createOAuthState, readOAuthState } from './oauth-state';

describe('FeePaymentsService', () => {
  let service: FeePaymentsService;
  const prisma = {
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    marketplaceFeeSetting: { findUnique: jest.fn() },
    auditEvent: { create: jest.fn() },
    ledgerEntry: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    familyLedgerAdjustment: { count: jest.fn() },
    guardianLink: { findUnique: jest.fn() },
    dojoMembership: { findUnique: jest.fn(), findMany: jest.fn() },
    dojo: { findUnique: jest.fn() },
    user: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    feeMandate: {
      count: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    studentFee: { findUnique: jest.fn() },
    feePlan: { findFirst: jest.fn() },
    dojoPaymentAccount: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    feeCheckout: {
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
  };
  const mail = { send: jest.fn() };
  const audit = { record: jest.fn() };
  const mp = {
    exchangeOAuthCode: jest.fn(),
    refreshOAuthToken: jest.fn(),
    getAccount: jest.fn(),
    createPreference: jest.fn(),
    createPreapproval: jest.fn(),
    getPayment: jest.fn(),
    findPayments: jest.fn(),
  };

  const entry = {
    id: 'entry-1',
    kind: LedgerKind.INCOME,
    title: 'Mensualidad octubre 2026 · Martina',
    status: LedgerStatus.PENDING,
    amountCents: 30000,
    currency: 'CLP',
    period: '2026-10',
    studentId: 'kid',
    dojoId: 'dojo-1',
    student: { name: 'Martina' },
    dojo: { name: 'Isshin Akira Kan' },
  };
  const checkout = {
    financeSnapshot: null,
    id: 'chk-1',
    provider: FeePaymentProvider.MERCADOPAGO,
    checkoutUrl: null,
    testMode: false,
    tuuAccountId: null,
    tuuSecret: null,
    callbackAt: null,
    groupId: null,
    groupTotalCents: null,
    reconciledAt: null,
    status: PaymentStatus.PENDING,
    entryId: 'entry-1',
    dojoId: 'dojo-1',
    payerId: 'mom',
    preferenceId: 'pref-1',
    paymentId: null,
    paymentStatus: null,
    amountCents: 30000,
    feeCents: 300,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  function connectedAccount(expiresInDays = 120) {
    return {
      dojoId: 'dojo-1',
      accessToken: encryptSecret('APP_USR-seller'),
      refreshToken: encryptSecret('TG-refresh'),
      expiresAt: new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000),
    };
  }

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation(
      (fn: (client: typeof prisma) => Promise<unknown>) => fn(prisma),
    );
    prisma.feeCheckout.count.mockResolvedValue(0);
    prisma.feeMandate.count.mockResolvedValue(0);
    prisma.feeCheckout.findUnique.mockResolvedValue(checkout);
    prisma.feeCheckout.update.mockImplementation(({ data }) =>
      Promise.resolve({ ...checkout, ...data }),
    );
    prisma.user.findUniqueOrThrow.mockResolvedValue({
      accessMode: 'INDEPENDENT',
      birthDate: new Date('1990-01-01'),
    });
    process.env.MP_CLIENT_ID = '1234567890';
    process.env.MP_CLIENT_SECRET = 'secret';
    process.env.APP_PUBLIC_URL = 'https://dojirapp.cl';
    delete process.env.MP_MARKETPLACE_FEE_PERCENT;
    mail.send.mockResolvedValue(true);
    prisma.feeCheckout.findMany.mockResolvedValue([]);
    prisma.feeCheckout.updateMany.mockResolvedValue({ count: 1 });
    const module = await Test.createTestingModule({
      providers: [
        FeePaymentsService,
        FamilyAccessService,
        {
          provide: AuthorizationService,
          useValue: { assertStudentInDojo: jest.fn() },
        },
        { provide: PrismaService, useValue: prisma },
        { provide: MercadoPagoClient, useValue: mp },
        { provide: MailService, useValue: mail },
        { provide: AuditService, useValue: audit },
      ],
    }).compile();
    service = module.get(FeePaymentsService);
  });

  afterAll(() => {
    delete process.env.MP_CLIENT_ID;
    delete process.env.MP_CLIENT_SECRET;
  });

  it('uses the saved platform commission and falls back to zero or the environment', async () => {
    expect(await readMarketplaceFeePercent(prisma)).toBe(0);
    process.env.MP_MARKETPLACE_FEE_PERCENT = '2';
    expect(await readMarketplaceFeePercent(prisma)).toBe(2);
    prisma.marketplaceFeeSetting.findUnique.mockResolvedValue({
      feeBasisPoints: 0,
    });
    expect(await readMarketplaceFeePercent(prisma)).toBe(0);
  });

  it.each([0, 1])(
    'starts an automatic monthly payment at a %i percent platform fee',
    async (percent) => {
      process.env.MP_MARKETPLACE_FEE_PERCENT = String(percent);
      prisma.guardianLink.findUnique.mockResolvedValue({
        paymentResponsible: true,
        guardian: { birthDate: new Date('1990-01-01') },
      });
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.STUDENT,
        user: { name: 'Martina' },
        dojo: { name: 'Isshin Akira Kan' },
      });
      prisma.feePlan.findFirst.mockResolvedValue({ amountCents: 30000 });
      prisma.dojoPaymentAccount.findUnique.mockResolvedValue(
        connectedAccount(),
      );
      prisma.user.findUnique.mockResolvedValue({ email: 'mama@correo.cl' });
      prisma.feeMandate.findMany.mockResolvedValue([]);
      prisma.familyLedgerAdjustment.count.mockResolvedValue(0);
      prisma.feeMandate.create.mockResolvedValue({
        id: 'mandate',
        requestedFeeCents: percent * 300,
      });
      mp.createPreapproval.mockResolvedValue({
        id: 'pre',
        init_point: 'https://www.mercadopago.cl/subscriptions/checkout',
      });

      await service.startMandate('dojo-1', 'kid', 'mom');
      expect(prisma.feeMandate.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({ requestedFeeCents: percent * 300 }),
        }),
      );
      const [body, token] = mp.createPreapproval.mock.calls[0] as [
        Record<string, unknown>,
        string,
      ];
      expect(token).toBe('APP_USR-seller');
      expect(body.auto_recurring).toMatchObject({ transaction_amount: 30000 });
      if (percent === 0) expect(body).not.toHaveProperty('marketplace_fee');
      else expect(body).toHaveProperty('marketplace_fee', 300);
    },
  );

  describe('oauth state', () => {
    it('round-trips and rejects tampering or expiry', () => {
      const state = createOAuthState({ dojoId: 'dojo-1', userId: 'sensei' });
      expect(readOAuthState(state)).toMatchObject({
        dojoId: 'dojo-1',
        userId: 'sensei',
      });
      expect(readOAuthState(`${state}x`)).toBeNull();
      expect(readOAuthState(state, Date.now() + 16 * 60 * 1000)).toBeNull();
      expect(readOAuthState(undefined)).toBeNull();
    });
  });

  describe('connect', () => {
    it('builds the Mercado Pago consent link back to our API', async () => {
      prisma.user.findUnique.mockResolvedValue({ mfaEnabledAt: new Date() });
      const { url } = await service.connectUrl('dojo-1', 'sensei');
      const parsed = new URL(url);
      expect(parsed.origin + parsed.pathname).toBe(
        'https://auth.mercadopago.cl/authorization',
      );
      expect(parsed.searchParams.get('client_id')).toBe('1234567890');
      expect(parsed.searchParams.get('redirect_uri')).toBe(
        'https://dojirapp.cl/api/payments/mercadopago/oauth',
      );
      expect(readOAuthState(parsed.searchParams.get('state')!)).toMatchObject({
        dojoId: 'dojo-1',
        userId: 'sensei',
      });
    });

    it('refuses to connect Mercado Pago without two-step verification', async () => {
      prisma.user.findUnique.mockResolvedValue({ mfaEnabledAt: null });
      await expect(
        service.connectUrl('dojo-1', 'sensei'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('stores the encrypted tokens when the sensei accepts', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.PROFESSOR,
      });
      mp.exchangeOAuthCode.mockResolvedValue({
        access_token: 'APP_USR-seller',
        refresh_token: 'TG-refresh',
        expires_in: 15552000,
        user_id: 123,
      });
      mp.getAccount.mockResolvedValue({ id: 123, nickname: 'SENSEIJUAN' });

      const state = createOAuthState({ dojoId: 'dojo-1', userId: 'sensei' });
      await expect(service.finishConnect('code-1', state)).resolves.toBe(
        'https://dojirapp.cl/dojos/dojo-1/mensualidades?mp=conectado',
      );
      const saved = (
        prisma.dojoPaymentAccount.upsert.mock.calls as unknown as Array<
          [unknown]
        >
      )[0][0] as {
        create: Record<string, unknown>;
      };
      expect(saved.create).toMatchObject({
        dojoId: 'dojo-1',
        externalUserId: '123',
        nickname: 'SENSEIJUAN',
      });
      expect(saved.create.accessToken).not.toContain('APP_USR');
      expect(mail.send).not.toHaveBeenCalledWith(
        matching.objectContaining({
          subject: matching.stringContaining('[Dojirapp]'),
        }),
      );
    });

    it('tells every professor and Dojirapp when the receiving account changes', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.PROFESSOR,
      });
      prisma.dojoPaymentAccount.findUnique.mockResolvedValue({
        externalUserId: '999',
        updatedAt: new Date(Date.now() - 60 * 60 * 1000),
      });
      prisma.dojo.findUnique.mockResolvedValue({ name: 'Isshin Akira Kan' });
      prisma.user.findUnique.mockResolvedValue({
        name: 'Juan',
        email: 'juan@correo.cl',
      });
      prisma.dojoMembership.findMany.mockResolvedValue([
        { user: { email: 'juan@correo.cl', name: 'Juan' } },
        { user: { email: 'ana@correo.cl', name: 'Ana' } },
      ]);
      mp.exchangeOAuthCode.mockResolvedValue({
        access_token: 'APP_USR-x',
        expires_in: 100,
        user_id: 123,
      });
      mp.getAccount.mockResolvedValue({ id: 123, nickname: 'OTRA' });

      await service.finishConnect(
        'code-1',
        createOAuthState({ dojoId: 'dojo-1', userId: 'sensei' }),
      );
      const recipients = mail.send.mock.calls.map(
        ([message]) => (message as { to: string }).to,
      );
      expect(recipients).toEqual([
        'juan@correo.cl',
        'ana@correo.cl',
        'contacto@dojirapp.cl',
      ]);
      expect(
        (mail.send.mock.calls as unknown as Array<[{ subject: string }]>)[0][0]
          .subject,
      ).toContain('cambió la cuenta');
    });

    it('accepts each consent link only once', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.PROFESSOR,
      });
      const state = createOAuthState(
        { dojoId: 'dojo-1', userId: 'sensei' },
        Date.now() - 60_000,
      );
      prisma.dojoPaymentAccount.findUnique.mockResolvedValue({
        externalUserId: '123',
        updatedAt: new Date(),
      });
      await expect(service.finishConnect('code-2', state)).resolves.toContain(
        'mp=error',
      );
      expect(mp.exchangeOAuthCode).not.toHaveBeenCalled();
    });

    it('tells the professors when Mercado Pago is disconnected', async () => {
      prisma.dojoPaymentAccount.findUnique
        .mockResolvedValueOnce({ nickname: 'SENSEIJUAN' })
        .mockResolvedValue(null);
      prisma.feeMandate.findMany.mockResolvedValue([]);
      prisma.dojoMembership.findMany.mockResolvedValue([
        { user: { email: 'juan@correo.cl', name: 'Juan' } },
      ]);
      await service.disconnect('dojo-1', 'sensei');
      expect(prisma.dojoPaymentAccount.deleteMany).toHaveBeenCalledWith({
        where: { dojoId: 'dojo-1' },
      });
      expect(
        (mail.send.mock.calls as unknown as Array<[{ subject: string }]>)[0][0]
          .subject,
      ).toContain('desconectó');
    });

    it('refuses a state signed for someone who is no longer the sensei', async () => {
      prisma.dojoMembership.findUnique.mockResolvedValue({
        role: DojoRole.STUDENT,
      });
      const state = createOAuthState({ dojoId: 'dojo-1', userId: 'kid' });
      await expect(service.finishConnect('code-1', state)).resolves.toContain(
        'mp=error',
      );
      expect(mp.exchangeOAuthCode).not.toHaveBeenCalled();
    });
  });

  describe('startCheckout', () => {
    beforeEach(() => {
      prisma.ledgerEntry.findUnique.mockResolvedValue(entry);
      prisma.guardianLink.findUnique.mockResolvedValue({
        guardianId: 'mom',
        paymentResponsible: true,
        guardian: { birthDate: new Date('1990-01-01') },
      });
      prisma.dojoPaymentAccount.findUnique.mockResolvedValue(
        connectedAccount(),
      );
      prisma.user.findUnique.mockResolvedValue({ email: 'mama@correo.cl' });
      prisma.feeCheckout.create.mockImplementation(({ data }) =>
        Promise.resolve({ ...checkout, ...data }),
      );
      mp.createPreference.mockResolvedValue({
        id: 'pref-1',
        init_point: 'https://www.mercadopago.cl/checkout/v1/x',
      });
    });

    it('creates the preference with the school token and Dojirapp share', async () => {
      await expect(service.startCheckout('entry-1', 'mom')).resolves.toEqual({
        url: 'https://www.mercadopago.cl/checkout/v1/x',
      });
      expect(prisma.feeCheckout.create).toHaveBeenCalledWith({
        data: {
          entryId: 'entry-1',
          dojoId: 'dojo-1',
          payerId: 'mom',
          amountCents: 30000,
          feeCents: 0,
        },
      });
      const [token, body] = mp.createPreference.mock.calls[0] as [
        string,
        Record<string, unknown>,
      ];
      expect(token).toBe('APP_USR-seller');
      expect(body).toMatchObject({
        external_reference: 'chk-1',
        marketplace_fee: 0,
        notification_url:
          'https://dojirapp.cl/api/payments/mercadopago/notifications?pago=chk-1',
        payer: { email: 'mama@correo.cl' },
      });
    });

    it('only lets the student or their guardian pay', async () => {
      prisma.guardianLink.findUnique.mockResolvedValue(null);
      await expect(
        service.startCheckout('entry-1', 'stranger'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(mp.createPreference).not.toHaveBeenCalled();
    });

    it('refuses fees already paid and schools without Mercado Pago', async () => {
      prisma.ledgerEntry.findUnique.mockResolvedValueOnce({
        ...entry,
        status: LedgerStatus.PAID,
      });
      await expect(
        service.startCheckout('entry-1', 'kid'),
      ).rejects.toBeInstanceOf(BadRequestException);

      prisma.dojoPaymentAccount.findUnique.mockResolvedValue(null);
      await expect(service.startCheckout('entry-1', 'kid')).rejects.toThrow(
        'todavía no recibe pagos en línea',
      );
    });

    it('refreshes the school token when it is about to expire', async () => {
      prisma.dojoPaymentAccount.findUnique.mockResolvedValue(
        connectedAccount(3),
      );
      mp.refreshOAuthToken.mockResolvedValue({
        access_token: 'APP_USR-new',
        expires_in: 15552000,
        user_id: 123,
      });
      await service.startCheckout('entry-1', 'kid');
      expect(mp.refreshOAuthToken).toHaveBeenCalledWith('TG-refresh');
      expect(
        (mp.createPreference.mock.calls as unknown as Array<[string]>)[0][0],
      ).toBe('APP_USR-new');
    });

    it('does not open a second payment while the first one settles', async () => {
      prisma.feeCheckout.findMany.mockResolvedValue([checkout]);
      prisma.ledgerEntry.findUnique
        .mockResolvedValueOnce(entry)
        .mockResolvedValue({
          status: LedgerStatus.PENDING,
          amountCents: 30000,
          currency: 'CLP',
          note: null,
        });
      mp.findPayments.mockResolvedValue([
        {
          id: 7,
          status: 'in_process',
          external_reference: 'chk-1',
          transaction_amount: 30000,
        },
      ]);
      await expect(service.startCheckout('entry-1', 'kid')).rejects.toThrow(
        'Ya hay un pago en proceso',
      );
      expect(mp.createPreference).not.toHaveBeenCalled();
    });

    it('opens a new payment when the earlier attempt was abandoned', async () => {
      prisma.feeCheckout.findMany.mockResolvedValue([checkout]);
      mp.findPayments.mockResolvedValue([]);
      await expect(
        service.startCheckout('entry-1', 'kid'),
      ).resolves.toHaveProperty('url');
    });

    it('preserves an ambiguous attempt for reconciliation when preference creation fails', async () => {
      mp.createPreference.mockRejectedValue(new Error('boom'));
      await expect(service.startCheckout('entry-1', 'kid')).rejects.toThrow(
        'boom',
      );
      expect(prisma.feeCheckout.update).toHaveBeenCalledWith({
        where: { id: 'chk-1' },
        data: { paymentStatus: 'requires_review' },
      });
    });
  });

  describe('applyPayment', () => {
    const approved = {
      id: 991,
      status: 'approved',
      external_reference: 'chk-1',
      transaction_amount: 30000,
    };

    it('records review when an already paid fee receives another payment', async () => {
      prisma.ledgerEntry.findUnique.mockResolvedValue({
        status: LedgerStatus.PAID,
        note: 'Efectivo',
      });
      await service.applyPayment(checkout, approved);
      expect(prisma.auditEvent.create).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({ action: 'payment.review' }),
        }),
      );
    });

    it('stays quiet when the notification and the return page apply the same payment', async () => {
      prisma.feeCheckout.updateMany.mockResolvedValue({ count: 0 });
      prisma.ledgerEntry.findUnique.mockResolvedValue({
        status: LedgerStatus.PAID,
        note: null,
      });
      await service.applyPayment(checkout, approved);
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('marks the monthly fee paid on the Chilean day it was approved', async () => {
      prisma.ledgerEntry.findUnique.mockResolvedValue({
        status: LedgerStatus.PENDING,
        amountCents: 30000,
        currency: 'CLP',
        note: 'Mensualidad',
      });
      await service.applyPayment(checkout, {
        id: 991,
        status: 'approved',
        external_reference: 'chk-1',
        transaction_amount: 30000,
        date_approved: '2026-10-08T01:30:00.000Z',
      });
      expect(prisma.ledgerEntry.update).toHaveBeenCalledWith({
        where: { id: 'entry-1' },
        data: {
          status: LedgerStatus.PAID,
          paidOn: new Date('2026-10-07T12:00:00.000Z'),
          note: 'Mensualidad · Pagada con Mercado Pago',
        },
      });
    });

    it('ignores payments of another checkout or with a different amount', async () => {
      await expect(
        service.applyPayment(checkout, {
          id: 1,
          status: 'approved',
          external_reference: 'other',
          transaction_amount: 30000,
        }),
      ).resolves.toBeNull();
      await expect(
        service.applyPayment(checkout, {
          id: 1,
          status: 'approved',
          external_reference: 'chk-1',
          transaction_amount: 10,
        }),
      ).resolves.toBeNull();
      expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
    });

    it('keeps a refund for review without automatically recreating a debt', async () => {
      prisma.ledgerEntry.findUnique.mockResolvedValue({
        status: LedgerStatus.PAID,
        note: 'Mensualidad · Pagada con Mercado Pago',
      });
      await service.applyPayment(
        { ...checkout, status: PaymentStatus.PAID, paymentId: '991' },
        {
          id: 991,
          status: 'refunded',
          external_reference: 'chk-1',
          transaction_amount: 30000,
        },
      );
      expect(prisma.ledgerEntry.update).not.toHaveBeenCalled();
      expect(prisma.feeCheckout.update).toHaveBeenCalledWith(
        matching.objectContaining({
          data: matching.objectContaining({
            paymentStatus: 'completed_requires_review',
          }),
        }),
      );
    });
  });

  it('reads notifications with the school token', async () => {
    prisma.feeCheckout.findUnique.mockResolvedValue(checkout);
    prisma.dojoPaymentAccount.findUnique.mockResolvedValue(connectedAccount());
    prisma.ledgerEntry.findUnique.mockResolvedValue({
      status: LedgerStatus.PENDING,
      amountCents: 30000,
      currency: 'CLP',
      note: null,
    });
    mp.getPayment.mockResolvedValue({
      id: 5,
      status: 'approved',
      external_reference: 'chk-1',
      transaction_amount: 30000,
    });

    await expect(
      service.handleNotification('chk-1', 'payment', '5'),
    ).resolves.toEqual({ ok: true });
    expect(mp.getPayment).toHaveBeenCalledWith('APP_USR-seller', '5');
    await expect(
      service.handleNotification('chk-1', 'merchant_order', '5'),
    ).resolves.toEqual({ ignored: true });
  });
});
