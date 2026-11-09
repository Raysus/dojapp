import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  BillingCheckoutStatus,
  PaymentProvider,
  SubscriptionStatus,
} from '@prisma/client';
import { MailService } from '../mail/mail.service';
import { adminAlertEmail } from '../mail/mail.templates';
import { PrismaService } from '../prisma/prisma.service';
import { BillingService } from './billing.service';
import {
  MercadoPagoClient,
  MercadoPagoRejectedRequest,
  type MpAuthorizedPayment,
  type MpPreapproval,
  isMercadoPagoEnabled,
} from './mercadopago.client';

const PREAPPROVAL_TOPICS = new Set(['subscription_preapproval', 'preapproval']);
const AUTHORIZED_PAYMENT_TOPICS = new Set([
  'subscription_authorized_payment',
  'authorized_payment',
]);
/** A subscription authorized but not yet charged is still checked when the sensei comes back. */
const RECENT_CHECKOUT_MS = 3 * 24 * 60 * 60 * 1000;

type Checkout = {
  id: string;
  dojoId: string;
  planId: string;
  payerEmail: string;
  amountCents: number;
  externalId: string | null;
  activatedAt: Date | null;
  status: BillingCheckoutStatus;
};

function appUrl() {
  return (process.env.APP_PUBLIC_URL?.trim() || 'https://dojirapp.cl').replace(
    /\/+$/,
    '',
  );
}

function toDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function mandateAmount(preapproval: MpPreapproval): number | undefined {
  const amount = Number(preapproval.auto_recurring?.transaction_amount);
  return preapproval.auto_recurring?.currency_id === 'CLP' &&
    Number.isSafeInteger(amount) &&
    amount > 0
    ? amount
    : undefined;
}

@Injectable()
export class PlanSubscriptionService {
  private readonly logger = new Logger(PlanSubscriptionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly billing: BillingService,
    private readonly mp: MercadoPagoClient,
    private readonly mail: MailService,
  ) {}

  async startCheckout(
    dojoId: string,
    userId: string,
    planSlug: string,
    payerEmail: string,
    expectedPriceCents?: number,
  ) {
    if (!isMercadoPagoEnabled()) {
      throw new BadRequestException(
        'El pago en línea todavía no está disponible. Escríbenos para cambiar de plan.',
      );
    }

    const email = payerEmail.trim().toLowerCase();
    while (true) {
      const { dojo, plan, checkout, created } = await this.reserveCheckout(
        dojoId,
        userId,
        planSlug,
        email,
        expectedPriceCents,
      );
      if (created) return this.createCheckoutLink(checkout, plan, dojo.name);

      if (!checkout.externalId) {
        throw new ConflictException(
          'Hay un intento en verificación con Mercado Pago. Revisa el plan en unos minutos. Si el aviso continúa, contacta a soporte.',
        );
      }
      const remote = await this.mp.getPreapproval(checkout.externalId);
      if (remote.id !== checkout.externalId) {
        throw new ConflictException(
          'Mercado Pago devolvió un intento distinto. Contacta a soporte.',
        );
      }
      if (remote.status === 'cancelled') {
        await this.applyPreapproval(remote);
        continue;
      }
      if (remote.status === 'paused') {
        throw new ConflictException(
          'Hay un intento pausado en Mercado Pago. Contacta a soporte para revisarlo.',
        );
      }
      if (
        remote.status !== 'pending' ||
        checkout.status !== BillingCheckoutStatus.PENDING
      ) {
        await this.applyPreapproval(remote);
        throw new ConflictException(
          'Mercado Pago está confirmando un intento anterior. Actualiza el estado de tu plan antes de volver a pagar.',
        );
      }

      if (checkout.planId === plan.id && checkout.payerEmail === email) {
        if (
          checkout.amountCents === plan.priceCents &&
          (mandateAmount(remote) ?? checkout.amountCents) === plan.priceCents
        ) {
          return this.checkoutLink(remote);
        }
        // An unapproved link from an earlier catalog price must close before issuing a new one.
        const cancelled = await this.mp.cancelPreapproval(checkout.externalId);
        if (
          cancelled.id === checkout.externalId &&
          cancelled.status === 'cancelled'
        ) {
          await this.applyPreapproval(cancelled);
          continue;
        }
      }
      throw new ConflictException(
        'Hay un enlace pendiente con otras condiciones. Finaliza ese intento o contacta a soporte para cancelarlo.',
      );
    }
  }

  private reserveCheckout(
    dojoId: string,
    userId: string,
    planSlug: string,
    email: string,
    expectedPriceCents?: number,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR UPDATE`;
      const dojo = await tx.dojo.findUnique({
        where: { id: dojoId },
        select: { name: true },
      });
      if (!dojo) throw new NotFoundException('La escuela no existe');
      const plan = await tx.billingPlan.findUnique({
        where: { slug: planSlug },
      });
      if (!plan || !plan.active || plan.requiresQuote || plan.priceCents <= 0) {
        throw new BadRequestException('Ese plan no se paga en línea');
      }
      if (
        expectedPriceCents != null &&
        plan.priceCents !== expectedPriceCents
      ) {
        throw new ConflictException(
          'El precio del plan cambió. Revisa el precio actualizado antes de pagar.',
        );
      }
      const usage = await this.billing.getUsage(dojoId, tx);
      if (
        plan.maxActiveStudents != null &&
        usage.used > plan.maxActiveStudents
      ) {
        throw new BadRequestException(
          `Tienes ${usage.used} alumnos y el plan ${plan.name} admite hasta ${plan.maxActiveStudents}.`,
        );
      }
      const subscription = await tx.dojoSubscription.findUnique({
        where: { dojoId },
      });
      if (
        subscription?.provider === PaymentProvider.MERCADOPAGO &&
        subscription.planId === plan.id &&
        !subscription.endsAt
      ) {
        throw new BadRequestException(
          `Tu escuela ya paga el plan ${plan.name}.`,
        );
      }
      const existing = await tx.billingCheckout.findFirst({
        where: {
          dojoId,
          activatedAt: null,
          status: {
            in: [
              BillingCheckoutStatus.PENDING,
              BillingCheckoutStatus.AUTHORIZED,
            ],
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      if (existing) return { dojo, plan, checkout: existing, created: false };
      const checkout = await tx.billingCheckout.create({
        data: {
          dojoId,
          planId: plan.id,
          payerEmail: email,
          amountCents: plan.priceCents,
          createdById: userId,
        },
      });
      return { dojo, plan, checkout, created: true };
    });
  }

  private async createCheckoutLink(
    checkout: Checkout,
    plan: { name: string; slug: string; currency: string },
    dojoName: string,
  ) {
    let preapproval: MpPreapproval;
    try {
      preapproval = await this.mp.createPreapproval({
        reason: `Dojirapp · Plan ${plan.name} · ${dojoName}`.slice(0, 120),
        external_reference: checkout.id,
        payer_email: checkout.payerEmail,
        back_url: `${appUrl()}/dojos/${checkout.dojoId}/plan?pago=listo&plan=${encodeURIComponent(plan.slug)}`,
        auto_recurring: {
          frequency: 1,
          frequency_type: 'months',
          transaction_amount: checkout.amountCents,
          currency_id: plan.currency,
        },
        status: 'pending',
      });
    } catch (error) {
      if (error instanceof MercadoPagoRejectedRequest) {
        await this.prisma.billingCheckout.updateMany({
          where: {
            id: checkout.id,
            status: BillingCheckoutStatus.PENDING,
            externalId: null,
          },
          data: { status: BillingCheckoutStatus.CANCELLED },
        });
      }
      throw error;
    }

    await this.prisma.billingCheckout.update({
      where: { id: checkout.id },
      data: { externalId: preapproval.id },
    });
    return this.checkoutLink(preapproval);
  }

  private checkoutLink(preapproval: MpPreapproval) {
    if (!preapproval.init_point) {
      throw new BadRequestException(
        'Mercado Pago no entregó el enlace de pago. Intenta de nuevo.',
      );
    }
    return { url: preapproval.init_point };
  }

  async handleNotification(
    topic: string | undefined,
    dataId: string | undefined,
  ) {
    if (!topic || !dataId || !isMercadoPagoEnabled()) return { ignored: true };
    if (PREAPPROVAL_TOPICS.has(topic)) {
      try {
        if (await this.applyPreapproval(await this.mp.getPreapproval(dataId)))
          return { ok: true };
      } catch {
        /* Seller-owned student fee subscriptions are handled next. */
      }
      return { ignored: true };
    }
    if (AUTHORIZED_PAYMENT_TOPICS.has(topic)) {
      try {
        if (
          await this.applyAuthorizedPayment(
            await this.mp.getAuthorizedPayment(dataId),
          )
        )
          return { ok: true };
      } catch {
        /* Same as above: the fee handler looks it up with the school's token. */
      }
      return { ignored: true };
    }
    return { ignored: true };
  }

  /** Pulls the latest state from Mercado Pago, for when the sensei comes back before the notification. */
  async sync(dojoId: string) {
    if (isMercadoPagoEnabled()) {
      const [recent, subscription] = await Promise.all([
        this.prisma.billingCheckout.findMany({
          where: {
            dojoId,
            status: {
              in: [
                BillingCheckoutStatus.PENDING,
                BillingCheckoutStatus.AUTHORIZED,
              ],
            },
            externalId: { not: null },
            createdAt: { gte: new Date(Date.now() - RECENT_CHECKOUT_MS) },
          },
          orderBy: { createdAt: 'desc' },
          take: 3,
        }),
        this.prisma.dojoSubscription.findUnique({ where: { dojoId } }),
      ]);
      const ids = new Set<string>();
      for (const checkout of recent)
        if (checkout.externalId) ids.add(checkout.externalId);
      if (
        subscription?.provider === PaymentProvider.MERCADOPAGO &&
        subscription.externalId
      ) {
        ids.add(subscription.externalId);
      }
      for (const id of ids) {
        const preapproval = await this.mp.getPreapproval(id);
        const handled = await this.applyPreapproval(preapproval);
        if (
          !handled &&
          id === subscription?.externalId &&
          preapproval.id === id &&
          preapproval.status === 'authorized'
        ) {
          const amount = mandateAmount(preapproval);
          if (amount !== undefined) {
            await this.prisma.dojoSubscription.updateMany({
              where: {
                dojoId,
                provider: PaymentProvider.MERCADOPAGO,
                externalId: id,
                endsAt: null,
              },
              data: { agreedAmountCents: amount },
            });
          }
        }
      }
    }
    return this.billing.getUsage(dojoId);
  }

  async cancel(dojoId: string) {
    const subscription = await this.prisma.dojoSubscription.findUnique({
      where: { dojoId },
    });
    if (
      subscription?.provider !== PaymentProvider.MERCADOPAGO ||
      !subscription.externalId
    ) {
      throw new BadRequestException(
        'Tu escuela no tiene un pago automático activo',
      );
    }
    if (!subscription.endsAt) {
      await this.mp.cancelPreapproval(subscription.externalId);
      await this.prisma.dojoSubscription.update({
        where: { dojoId },
        data: {
          endsAt: this.paidUntil(subscription.nextChargeAt),
          nextChargeAt: null,
        },
      });
    }
    return this.billing.getUsage(dojoId);
  }

  listCharges(dojoId: string) {
    return this.prisma.billingCharge.findMany({
      where: { dojoId },
      orderBy: { createdAt: 'desc' },
      take: 24,
      select: {
        id: true,
        amountCents: true,
        currency: true,
        status: true,
        paymentStatus: true,
        chargedAt: true,
        createdAt: true,
      },
    });
  }

  async applyPreapproval(preapproval: MpPreapproval) {
    const checkout = await this.prisma.billingCheckout.findFirst({
      where: {
        OR: [
          { externalId: preapproval.id },
          ...(preapproval.external_reference
            ? [{ id: preapproval.external_reference }]
            : []),
        ],
      },
    });
    if (!checkout) {
      this.logger.warn(`Unknown Mercado Pago subscription ${preapproval.id}`);
      return false;
    }

    if (preapproval.status === 'pending' && !checkout.externalId) {
      await this.prisma.billingCheckout.updateMany({
        where: {
          id: checkout.id,
          externalId: null,
          status: BillingCheckoutStatus.PENDING,
        },
        data: { externalId: preapproval.id },
      });
      return true;
    }

    if (preapproval.status === 'authorized') {
      if (checkout.status === BillingCheckoutStatus.CANCELLED) return true;
      await this.markAuthorized(checkout, preapproval.id);
      const current = await this.prisma.dojoSubscription.findUnique({
        where: { dojoId: checkout.dojoId },
        select: { externalId: true },
      });
      // Authorizing the card is not paying: the plan changes once the first charge is approved.
      if (
        current?.externalId === preapproval.id ||
        (!checkout.activatedAt &&
          (await this.firstChargeApproved(checkout.dojoId, preapproval.id)))
      ) {
        await this.activate(
          { ...checkout, status: BillingCheckoutStatus.AUTHORIZED },
          preapproval,
        );
      }
      return true;
    }

    if (preapproval.status === 'cancelled' || preapproval.status === 'paused') {
      if (checkout.status !== BillingCheckoutStatus.CANCELLED) {
        await this.prisma.billingCheckout.update({
          where: { id: checkout.id },
          data: {
            status: BillingCheckoutStatus.CANCELLED,
            externalId: checkout.externalId ?? preapproval.id,
          },
        });
      }
      const subscription = await this.prisma.dojoSubscription.findUnique({
        where: { externalId: preapproval.id },
      });
      if (subscription && !subscription.endsAt) {
        await this.prisma.dojoSubscription.update({
          where: { id: subscription.id },
          data: {
            endsAt: this.paidUntil(subscription.nextChargeAt),
            nextChargeAt: null,
          },
        });
      }
    }
    return true;
  }

  async applyAuthorizedPayment(payment: MpAuthorizedPayment) {
    const checkout = await this.prisma.billingCheckout.findUnique({
      where: { externalId: payment.preapproval_id },
    });
    if (!checkout) {
      this.logger.warn(
        `Charge ${payment.id} belongs to an unknown subscription`,
      );
      return false;
    }
    await this.recordCharge(payment, checkout.dojoId);

    const subscription = await this.prisma.dojoSubscription.findUnique({
      where: { externalId: payment.preapproval_id },
    });
    if (!subscription) {
      if (
        payment.payment?.status === 'approved' &&
        !checkout.activatedAt &&
        checkout.status !== BillingCheckoutStatus.CANCELLED
      ) {
        const preapproval = await this.mp.getPreapproval(
          payment.preapproval_id,
        );
        if (preapproval.status === 'authorized')
          await this.activate(checkout, preapproval);
      }
      return true;
    }
    if (subscription.endsAt) return true;

    if (payment.payment?.status === 'approved') {
      const preapproval = await this.mp.getPreapproval(payment.preapproval_id);
      await this.prisma.dojoSubscription.update({
        where: { id: subscription.id },
        data: {
          status: SubscriptionStatus.ACTIVE,
          nextChargeAt:
            toDate(preapproval.next_payment_date) ?? subscription.nextChargeAt,
          agreedAmountCents: mandateAmount(preapproval),
        },
      });
    } else if (payment.payment?.status === 'rejected') {
      await this.prisma.dojoSubscription.update({
        where: { id: subscription.id },
        data: { status: SubscriptionStatus.PAST_DUE },
      });
    }
    return true;
  }

  private async recordCharge(payment: MpAuthorizedPayment, dojoId: string) {
    const data = {
      preapprovalId: payment.preapproval_id,
      dojoId,
      amountCents: Math.round(Number(payment.transaction_amount) || 0),
      currency: payment.currency_id ?? 'CLP',
      status: payment.status,
      paymentStatus: payment.payment?.status ?? null,
      chargedAt: toDate(payment.debit_date) ?? toDate(payment.date_created),
    };
    await this.prisma.billingCharge.upsert({
      where: { externalId: String(payment.id) },
      update: data,
      create: { externalId: String(payment.id), ...data },
    });
  }

  private async firstChargeApproved(dojoId: string, preapprovalId: string) {
    const recorded = await this.prisma.billingCharge.findFirst({
      where: { preapprovalId, paymentStatus: 'approved' },
      select: { id: true },
    });
    if (recorded) return true;
    let charges: MpAuthorizedPayment[];
    try {
      charges = await this.mp.findAuthorizedPayments(preapprovalId);
    } catch {
      return false;
    }
    for (const charge of charges) await this.recordCharge(charge, dojoId);
    return charges.some((charge) => charge.payment?.status === 'approved');
  }

  private async markAuthorized(checkout: Checkout, preapprovalId: string) {
    if (checkout.status === BillingCheckoutStatus.AUTHORIZED) return;
    await this.prisma.billingCheckout.updateMany({
      where: { id: checkout.id, status: BillingCheckoutStatus.PENDING },
      data: {
        status: BillingCheckoutStatus.AUTHORIZED,
        externalId: preapprovalId,
      },
    });
  }

  private async activate(checkout: Checkout, preapproval: MpPreapproval) {
    const { dojoId } = checkout;
    const replaced = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR UPDATE`;
      const current = await tx.dojoSubscription.findUnique({
        where: { dojoId },
      });
      const sameMandate = current?.externalId === preapproval.id;
      if (sameMandate && current.endsAt) return null;
      const activated = await tx.billingCheckout.updateMany({
        where: {
          id: checkout.id,
          activatedAt: null,
          status: { not: BillingCheckoutStatus.CANCELLED },
        },
        data: {
          activatedAt: new Date(),
          status: BillingCheckoutStatus.AUTHORIZED,
          externalId: preapproval.id,
        },
      });
      if (!sameMandate && !activated.count) return null;
      const data = {
        planId: checkout.planId,
        status: sameMandate ? current.status : SubscriptionStatus.ACTIVE,
        provider: PaymentProvider.MERCADOPAGO,
        externalId: preapproval.id,
        payerEmail:
          preapproval.payer_email?.toLowerCase() || checkout.payerEmail,
        nextChargeAt: toDate(preapproval.next_payment_date),
        agreedAmountCents:
          mandateAmount(preapproval) ??
          (sameMandate ? current.agreedAmountCents : null) ??
          checkout.amountCents,
        endsAt: null,
      };
      await tx.dojoSubscription.upsert({
        where: { dojoId },
        update: data,
        create: { dojoId, ...data },
      });
      return !sameMandate && current?.provider === PaymentProvider.MERCADOPAGO
        ? current.externalId
        : null;
    });

    if (replaced) {
      try {
        await this.mp.cancelPreapproval(replaced);
      } catch {
        this.logger.warn(
          `Could not cancel replaced subscription ${replaced}; cancel it from the Mercado Pago panel`,
        );
        await this.mail
          .send(
            adminAlertEmail({
              subject: 'Suscripción anterior sin cancelar',
              lines: [
                `La escuela ${checkout.dojoId} cambió de plan y no se pudo cancelar su suscripción anterior.`,
                `Cancela la suscripción ${replaced} desde el panel de Mercado Pago para no cobrarle dos veces.`,
              ],
            }),
          )
          .catch(() => undefined);
      }
    }
  }

  private paidUntil(nextChargeAt: Date | null) {
    const now = new Date();
    return nextChargeAt && nextChargeAt > now ? nextChargeAt : now;
  }
}
