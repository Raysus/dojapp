import { matching } from '../../test/matchers';
import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  BillingCheckoutStatus,
  PaymentProvider,
  SubscriptionStatus,
} from '@prisma/client';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { BillingService } from './billing.service';
import { MercadoPagoClient } from './mercadopago.client';
import { PlanSubscriptionService } from './plan-subscription.service';

describe('PlanSubscriptionService', () => {
  let service: PlanSubscriptionService;
  const prisma = {
    billingPlan: { findUnique: jest.fn() },
    dojo: { findUnique: jest.fn() },
    dojoSubscription: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      update: jest.fn(),
    },
    billingCheckout: {
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    billingCharge: {
      upsert: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
  };
  const billing = { getUsage: jest.fn() };
  const mp = {
    createPreapproval: jest.fn(),
    getPreapproval: jest.fn(),
    cancelPreapproval: jest.fn(),
    getAuthorizedPayment: jest.fn(),
    findAuthorizedPayments: jest.fn(),
  };
  const mail = { send: jest.fn() };

  const escuela = {
    id: 'plan-escuela',
    slug: 'escuela',
    name: 'Escuela',
    priceCents: 20900,
    currency: 'CLP',
    maxActiveStudents: 35,
    requiresQuote: false,
    active: true,
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    process.env.MP_ACCESS_TOKEN = 'TEST-token';
    process.env.APP_PUBLIC_URL = 'https://dojirapp.cl';
    const module = await Test.createTestingModule({
      providers: [
        PlanSubscriptionService,
        { provide: PrismaService, useValue: prisma },
        { provide: BillingService, useValue: billing },
        { provide: MercadoPagoClient, useValue: mp },
        { provide: MailService, useValue: mail },
      ],
    }).compile();
    service = module.get(PlanSubscriptionService);
  });

  afterAll(() => {
    delete process.env.MP_ACCESS_TOKEN;
  });

  describe('startCheckout', () => {
    beforeEach(() => {
      prisma.billingPlan.findUnique.mockResolvedValue(escuela);
      prisma.dojo.findUnique.mockResolvedValue({ name: 'Isshin Akira' });
      billing.getUsage.mockResolvedValue({ used: 20 });
      prisma.dojoSubscription.findUnique.mockResolvedValue(null);
      prisma.billingCheckout.create.mockResolvedValue({ id: 'chk-1' });
    });

    it('is unavailable until Mercado Pago credentials are configured', async () => {
      delete process.env.MP_ACCESS_TOKEN;
      await expect(
        service.startCheckout('dojo-1', 'user-1', 'escuela', 'sensei@x.cl'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mp.createPreapproval).not.toHaveBeenCalled();
    });

    it('refuses a plan smaller than the current roster', async () => {
      billing.getUsage.mockResolvedValue({ used: 40 });
      await expect(
        service.startCheckout('dojo-1', 'user-1', 'escuela', 'sensei@x.cl'),
      ).rejects.toThrow('Tienes 40 alumnos y el plan Escuela admite hasta 35.');
    });

    it('refuses free and quoted plans', async () => {
      prisma.billingPlan.findUnique.mockResolvedValue({
        ...escuela,
        priceCents: 0,
      });
      await expect(
        service.startCheckout('dojo-1', 'user-1', 'dojo', 'sensei@x.cl'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('creates a monthly subscription for the plan price and returns the Mercado Pago link', async () => {
      mp.createPreapproval.mockResolvedValue({
        id: 'pre-1',
        init_point: 'https://mp.test/sub/pre-1',
      });

      await expect(
        service.startCheckout('dojo-1', 'user-1', 'escuela', ' Sensei@X.cl '),
      ).resolves.toEqual({
        url: 'https://mp.test/sub/pre-1',
      });
      expect(mp.createPreapproval).toHaveBeenCalledWith({
        reason: 'Dojirapp · Plan Escuela · Isshin Akira',
        external_reference: 'chk-1',
        payer_email: 'sensei@x.cl',
        back_url:
          'https://dojirapp.cl/dojos/dojo-1/plan?pago=listo&plan=escuela',
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: 20900,
          currency_id: 'CLP',
        },
        status: 'pending',
      });
      expect(prisma.billingCheckout.update).toHaveBeenCalledWith({
        where: { id: 'chk-1' },
        data: { externalId: 'pre-1' },
      });
    });

    it('marks the checkout cancelled when Mercado Pago fails', async () => {
      mp.createPreapproval.mockRejectedValue(new Error('down'));
      await expect(
        service.startCheckout('dojo-1', 'user-1', 'escuela', 'sensei@x.cl'),
      ).rejects.toThrow('down');
      expect(prisma.billingCheckout.update).toHaveBeenCalledWith({
        where: { id: 'chk-1' },
        data: { status: BillingCheckoutStatus.CANCELLED },
      });
    });
  });

  describe('applyPreapproval', () => {
    const checkout = {
      id: 'chk-1',
      dojoId: 'dojo-1',
      planId: 'plan-escuela',
      payerEmail: 'sensei@x.cl',
      status: BillingCheckoutStatus.PENDING,
      externalId: 'pre-2',
    };

    it('keeps the current plan while the first charge of an authorized subscription is not approved', async () => {
      prisma.billingCheckout.findFirst.mockResolvedValue(checkout);
      prisma.dojoSubscription.findUnique.mockResolvedValue({
        provider: PaymentProvider.MERCADOPAGO,
        externalId: 'pre-old',
      });
      mp.findAuthorizedPayments.mockResolvedValue([
        {
          id: 70,
          preapproval_id: 'pre-2',
          transaction_amount: 20900,
          status: 'recycling',
          payment: { status: 'rejected' },
        },
      ]);

      await service.applyPreapproval({
        id: 'pre-2',
        status: 'authorized',
        external_reference: 'chk-1',
      });

      expect(prisma.billingCheckout.update).toHaveBeenCalledWith({
        where: { id: 'chk-1' },
        data: { status: BillingCheckoutStatus.AUTHORIZED, externalId: 'pre-2' },
      });
      expect(prisma.billingCharge.upsert).toHaveBeenCalledWith(
        matching.objectContaining({ where: { externalId: '70' } }),
      );
      expect(prisma.dojoSubscription.upsert).not.toHaveBeenCalled();
      expect(mp.cancelPreapproval).not.toHaveBeenCalled();
    });

    it('waits for the notification when Mercado Pago cannot list the charges', async () => {
      prisma.billingCheckout.findFirst.mockResolvedValue(checkout);
      prisma.dojoSubscription.findUnique.mockResolvedValue(null);
      mp.findAuthorizedPayments.mockRejectedValue(new Error('down'));

      await service.applyPreapproval({
        id: 'pre-2',
        status: 'authorized',
        external_reference: 'chk-1',
      });
      expect(prisma.dojoSubscription.upsert).not.toHaveBeenCalled();
    });

    it('activates the paid plan once the first charge is approved and cancels the one it replaces', async () => {
      prisma.billingCheckout.findFirst.mockResolvedValue(checkout);
      prisma.dojoSubscription.findUnique.mockResolvedValue({
        provider: PaymentProvider.MERCADOPAGO,
        externalId: 'pre-old',
      });
      mp.findAuthorizedPayments.mockResolvedValue([
        {
          id: 71,
          preapproval_id: 'pre-2',
          transaction_amount: 20900,
          status: 'processed',
          payment: { status: 'approved' },
        },
      ]);

      await service.applyPreapproval({
        id: 'pre-2',
        status: 'authorized',
        external_reference: 'chk-1',
        payer_email: 'Pago@X.cl',
        next_payment_date: '2026-11-09T10:00:00.000-03:00',
      });

      expect(prisma.dojoSubscription.upsert).toHaveBeenCalledWith(
        matching.objectContaining({
          where: { dojoId: 'dojo-1' },
          update: matching.objectContaining({
            planId: 'plan-escuela',
            status: SubscriptionStatus.ACTIVE,
            provider: PaymentProvider.MERCADOPAGO,
            externalId: 'pre-2',
            payerEmail: 'pago@x.cl',
            nextChargeAt: new Date('2026-11-09T13:00:00.000Z'),
            endsAt: null,
          }),
        }),
      );
      expect(mp.cancelPreapproval).toHaveBeenCalledWith('pre-old');
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('alerts Dojirapp when the replaced subscription cannot be cancelled', async () => {
      prisma.billingCheckout.findFirst.mockResolvedValue(checkout);
      prisma.dojoSubscription.findUnique.mockResolvedValue({
        provider: PaymentProvider.MERCADOPAGO,
        externalId: 'pre-old',
      });
      prisma.billingCharge.findFirst.mockResolvedValue({ id: 'charge-1' });
      mp.cancelPreapproval.mockRejectedValue(new Error('down'));
      mail.send.mockResolvedValue(true);

      await service.applyPreapproval({
        id: 'pre-2',
        status: 'authorized',
        external_reference: 'chk-1',
      });
      expect(mail.send).toHaveBeenCalledWith(
        matching.objectContaining({
          subject: '[Dojirapp] Suscripción anterior sin cancelar',
        }),
      );
    });

    it('keeps the paid plan until the paid month ends when the subscription is cancelled', async () => {
      const nextCharge = new Date(Date.now() + 5 * 86_400_000);
      prisma.billingCheckout.findFirst.mockResolvedValue({
        ...checkout,
        status: BillingCheckoutStatus.AUTHORIZED,
      });
      prisma.dojoSubscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        endsAt: null,
        nextChargeAt: nextCharge,
      });

      await service.applyPreapproval({ id: 'pre-2', status: 'cancelled' });

      expect(prisma.dojoSubscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-1' },
        data: { endsAt: nextCharge, nextChargeAt: null },
      });
    });

    it('ignores subscriptions Dojirapp did not create', async () => {
      prisma.billingCheckout.findFirst.mockResolvedValue(null);
      await service.applyPreapproval({ id: 'pre-x', status: 'authorized' });
      expect(prisma.dojoSubscription.upsert).not.toHaveBeenCalled();
    });
  });

  describe('applyAuthorizedPayment', () => {
    const authorizedCheckout = {
      id: 'chk-1',
      dojoId: 'dojo-1',
      planId: 'plan-escuela',
      payerEmail: 'sensei@x.cl',
      status: BillingCheckoutStatus.AUTHORIZED,
    };

    beforeEach(() => {
      prisma.billingCheckout.findUnique.mockResolvedValue(authorizedCheckout);
      prisma.dojoSubscription.findUnique.mockResolvedValue({
        id: 'sub-1',
        endsAt: null,
        nextChargeAt: null,
      });
    });

    it('switches the plan when the first charge of a new subscription is approved', async () => {
      prisma.dojoSubscription.findUnique.mockResolvedValue(null);
      mp.getPreapproval.mockResolvedValue({
        id: 'pre-2',
        status: 'authorized',
        payer_email: 'sensei@x.cl',
      });

      await service.applyAuthorizedPayment({
        id: 61150,
        preapproval_id: 'pre-2',
        transaction_amount: 20900,
        status: 'processed',
        payment: { id: 3, status: 'approved' },
      });

      expect(prisma.dojoSubscription.upsert).toHaveBeenCalledWith(
        matching.objectContaining({
          where: { dojoId: 'dojo-1' },
          create: matching.objectContaining({
            planId: 'plan-escuela',
            externalId: 'pre-2',
            status: SubscriptionStatus.ACTIVE,
          }),
        }),
      );
    });

    it('does not switch the plan when the first charge is rejected', async () => {
      prisma.dojoSubscription.findUnique.mockResolvedValue(null);
      await service.applyAuthorizedPayment({
        id: 61151,
        preapproval_id: 'pre-2',
        transaction_amount: 20900,
        status: 'recycling',
        payment: { id: 4, status: 'rejected' },
      });
      expect(mp.getPreapproval).not.toHaveBeenCalled();
      expect(prisma.dojoSubscription.upsert).not.toHaveBeenCalled();
    });

    it('records the charge and flags the school when the card is rejected', async () => {
      await service.applyAuthorizedPayment({
        id: 61142,
        preapproval_id: 'pre-2',
        transaction_amount: '20900.00',
        currency_id: 'CLP',
        status: 'recycling',
        debit_date: '2026-11-09T10:00:00.000-03:00',
        payment: { id: 1, status: 'rejected' },
      });

      expect(prisma.billingCharge.upsert).toHaveBeenCalledWith(
        matching.objectContaining({
          where: { externalId: '61142' },
          create: matching.objectContaining({
            amountCents: 20900,
            paymentStatus: 'rejected',
            dojoId: 'dojo-1',
          }),
        }),
      );
      expect(prisma.dojoSubscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-1' },
        data: { status: SubscriptionStatus.PAST_DUE },
      });
    });

    it('reactivates the school and moves the next charge date when a charge is approved', async () => {
      mp.getPreapproval.mockResolvedValue({
        id: 'pre-2',
        status: 'authorized',
        next_payment_date: '2026-12-09T13:00:00Z',
      });

      await service.applyAuthorizedPayment({
        id: 61143,
        preapproval_id: 'pre-2',
        transaction_amount: 20900,
        status: 'processed',
        payment: { id: 2, status: 'approved' },
      });

      expect(prisma.dojoSubscription.update).toHaveBeenCalledWith({
        where: { id: 'sub-1' },
        data: {
          status: SubscriptionStatus.ACTIVE,
          nextChargeAt: new Date('2026-12-09T13:00:00Z'),
        },
      });
    });
  });

  describe('cancel', () => {
    it('stops the automatic charge and keeps the plan until the paid month ends', async () => {
      const nextCharge = new Date(Date.now() + 10 * 86_400_000);
      prisma.dojoSubscription.findUnique.mockResolvedValue({
        provider: PaymentProvider.MERCADOPAGO,
        externalId: 'pre-2',
        endsAt: null,
        nextChargeAt: nextCharge,
      });
      billing.getUsage.mockResolvedValue({ planSlug: 'escuela' });

      await service.cancel('dojo-1');

      expect(mp.cancelPreapproval).toHaveBeenCalledWith('pre-2');
      expect(prisma.dojoSubscription.update).toHaveBeenCalledWith({
        where: { dojoId: 'dojo-1' },
        data: { endsAt: nextCharge, nextChargeAt: null },
      });
    });

    it('refuses when the school pays by hand', async () => {
      prisma.dojoSubscription.findUnique.mockResolvedValue({
        provider: PaymentProvider.NONE,
        externalId: null,
      });
      await expect(service.cancel('dojo-1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
