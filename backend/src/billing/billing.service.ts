import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DojoRole,
  PaymentProvider,
  SubscriptionStatus,
  type Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  BILLING_PLANS,
  DEFAULT_PLAN_SLUG,
  isAtStudentCap,
  PLAN_CAPABILITIES,
  planHasCapability,
  type PlanCapability,
} from './plans.catalog';
import { isMercadoPagoEnabled } from './mercadopago.client';
import {
  MARKETPLACE_FEE_SETTING_ID,
  readMarketplaceFeePercent,
} from '../fee-payments/fee-payment-settings';

const EDITABLE_PRICE_SLUGS = new Set(['escuela', 'honbu']);

export type BillingUsage = {
  dojoId: string;
  planId: string;
  planSlug: string;
  planName: string;
  priceCents: number;
  agreedAmountCents: number | null;
  currency: string;
  requiresQuote: boolean;
  used: number;
  cap: number | null;
  atCap: boolean;
  status: SubscriptionStatus;
  capabilities: PlanCapability[];
  provider: PaymentProvider;
  nextChargeAt: Date | null;
  endsAt: Date | null;
  payerEmail: string | null;
  onlinePayments: boolean;
};

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async listPublicPlans() {
    const plans = await this.prisma.billingPlan.findMany({
      where: { active: true },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        maxActiveStudents: true,
        priceCents: true,
        currency: true,
        requiresQuote: true,
        highlighted: true,
        features: true,
      },
    });

    return plans.map((plan) => ({
      ...plan,
      features: Array.isArray(plan.features) ? plan.features : [],
    }));
  }

  async listAdminPlans() {
    const plans = await this.listPublicPlans();
    return plans.map((plan) => ({
      ...plan,
      priceEditable: EDITABLE_PRICE_SLUGS.has(plan.slug),
    }));
  }

  async updatePlanPrice(slug: string, priceCents: number) {
    if (!EDITABLE_PRICE_SLUGS.has(slug)) {
      throw new BadRequestException(
        'Este plan no tiene un precio mensual editable',
      );
    }
    const updated = await this.prisma.billingPlan.updateMany({
      where: { slug, active: true, requiresQuote: false },
      data: { priceCents },
    });
    if (updated.count !== 1) {
      throw new NotFoundException('Plan no disponible');
    }
    return { slug, priceCents };
  }

  async getMarketplaceFee() {
    return { feePercent: await readMarketplaceFeePercent(this.prisma) };
  }

  async updateMarketplaceFee(feeBasisPoints: number) {
    const setting = await this.prisma.marketplaceFeeSetting.upsert({
      where: { id: MARKETPLACE_FEE_SETTING_ID },
      create: { id: MARKETPLACE_FEE_SETTING_ID, feeBasisPoints },
      update: { feeBasisPoints },
    });
    return { feePercent: setting.feeBasisPoints / 100 };
  }

  async ensureDefaultSubscription(
    dojoId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const existing = await db.dojoSubscription.findUnique({
      where: { dojoId },
    });
    if (existing && !(existing.endsAt && existing.endsAt <= new Date()))
      return existing;

    const plan = await db.billingPlan.findUnique({
      where: { slug: DEFAULT_PLAN_SLUG },
    });
    if (!plan) {
      throw new BadRequestException('No hay un plan gratuito configurado');
    }

    if (existing) {
      return db.dojoSubscription.update({
        where: { dojoId },
        data: {
          planId: plan.id,
          status: SubscriptionStatus.ACTIVE,
          provider: PaymentProvider.NONE,
          externalId: null,
          payerEmail: null,
          agreedAmountCents: null,
          nextChargeAt: null,
          endsAt: null,
        },
      });
    }

    return db.dojoSubscription.create({
      data: { dojoId, planId: plan.id, status: SubscriptionStatus.ACTIVE },
    });
  }

  async getUsage(
    dojoId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<BillingUsage> {
    await this.ensureDefaultSubscription(dojoId, db);

    const [subscription, used] = await Promise.all([
      db.dojoSubscription.findUnique({
        where: { dojoId },
        include: { plan: true },
      }),
      db.dojoMembership.count({
        where: { dojoId, role: DojoRole.STUDENT },
      }),
    ]);

    if (!subscription) {
      throw new NotFoundException('La escuela no existe');
    }

    const cap = subscription.plan.maxActiveStudents;
    return {
      dojoId,
      planId: subscription.plan.id,
      planSlug: subscription.plan.slug,
      planName: subscription.plan.name,
      priceCents: subscription.plan.priceCents,
      agreedAmountCents: subscription.agreedAmountCents ?? null,
      currency: subscription.plan.currency,
      requiresQuote: subscription.plan.requiresQuote,
      used,
      cap,
      atCap: isAtStudentCap(used, cap),
      status: subscription.status,
      capabilities: [...(PLAN_CAPABILITIES[subscription.plan.slug] ?? [])],
      provider: subscription.provider,
      nextChargeAt: subscription.nextChargeAt,
      endsAt: subscription.endsAt,
      payerEmail: subscription.payerEmail,
      onlinePayments: isMercadoPagoEnabled(),
    };
  }

  async hasCapability(
    dojoId: string,
    capability: PlanCapability,
  ): Promise<boolean> {
    await this.ensureDefaultSubscription(dojoId);
    const subscription = await this.prisma.dojoSubscription.findUnique({
      where: { dojoId },
      select: {
        status: true,
        plan: { select: { slug: true } },
      },
    });
    if (!subscription || subscription.status !== SubscriptionStatus.ACTIVE) {
      return false;
    }
    return planHasCapability(subscription.plan.slug, capability);
  }

  /** Pass the current transaction when holding school locks, including first-plan creation. */
  async assertCanAddStudentSeat(
    dojoId: string,
    userId?: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (userId) {
      const membership = await db.dojoMembership.findUnique({
        where: { userId_dojoId: { userId, dojoId } },
        select: { role: true },
      });
      if (membership?.role === DojoRole.STUDENT) return;
    }

    const usage = await this.getUsage(dojoId, db);
    if (usage.status !== SubscriptionStatus.ACTIVE) {
      throw new BadRequestException(
        'La suscripción de esta escuela no está activa. Pide reactivarla desde el panel de administración.',
      );
    }
    if (usage.atCap) {
      throw new BadRequestException(
        `El plan ${usage.planName} admite hasta ${usage.cap} alumnos en lista. Revisa los planes o pide un cupo mayor.`,
      );
    }
  }

  async assignPlan(dojoId: string, planId: string, notes?: string) {
    const [dojo, plan] = await Promise.all([
      this.prisma.dojo.findUnique({
        where: { id: dojoId },
        select: { id: true },
      }),
      this.prisma.billingPlan.findUnique({ where: { id: planId } }),
    ]);
    if (!dojo) throw new NotFoundException('La escuela no existe');
    if (!plan || !plan.active) throw new BadRequestException('Plan inválido');

    return this.prisma.dojoSubscription.upsert({
      where: { dojoId },
      update: {
        planId,
        status: SubscriptionStatus.ACTIVE,
        notes: notes ?? null,
        endsAt: null,
      },
      create: {
        dojoId,
        planId,
        status: SubscriptionStatus.ACTIVE,
        notes: notes ?? null,
      },
      include: { plan: true },
    });
  }

  async createInquiry(body: {
    name: string;
    dojoName: string;
    email: string;
    style?: string;
    planSlug: string;
    message?: string;
  }) {
    const plan =
      BILLING_PLANS.find((p) => p.slug === body.planSlug) ??
      (await this.prisma.billingPlan.findUnique({
        where: { slug: body.planSlug },
      }));
    if (!plan) throw new BadRequestException('Plan de interés inválido');

    return this.prisma.billingInquiry.create({
      data: {
        name: body.name.trim(),
        dojoName: body.dojoName.trim(),
        email: body.email.trim().toLowerCase(),
        style: body.style?.trim() || null,
        planSlug: body.planSlug,
        message: body.message?.trim() || null,
      },
    });
  }

  listInquiries() {
    return this.prisma.billingInquiry.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  listDojoSubscriptions() {
    return this.prisma.dojo.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        style: { select: { name: true } },
        subscription: {
          select: {
            status: true,
            provider: true,
            nextChargeAt: true,
            endsAt: true,
            plan: {
              select: {
                id: true,
                slug: true,
                name: true,
                maxActiveStudents: true,
                priceCents: true,
                requiresQuote: true,
              },
            },
          },
        },
        _count: {
          select: { memberships: { where: { role: DojoRole.STUDENT } } },
        },
      },
      take: 200,
    });
  }
}
