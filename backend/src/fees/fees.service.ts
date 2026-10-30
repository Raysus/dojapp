import { TUU_AVAILABLE } from '../fee-payments/tuu.availability';
import { guardianManaged } from '../authorization/student-access';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  DojoRole,
  FeeMandateStatus,
  LedgerKind,
  LedgerStatus,
  type FeeAgreement,
  type FeePlan,
} from '@prisma/client';
import { isMarketplaceEnabled } from '../billing/mercadopago.client';
import { dayKey, isOverdue, todayKey } from '../finance/finance.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  FeeAgreementDto,
  FeePlanDto,
  FeeSettingsDto,
  StudentFeeDto,
} from './dto/fees.dto';
import {
  agreementLabel,
  chileMonth,
  dueDate,
  monthlyAmount,
  nextMonth,
  periodLabel,
  periodStart,
} from './fees.util';

const SWEEP_EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 2 * 60 * 1000;
const RECENT_DUES = 6;

type PlanRow = Pick<
  FeePlan,
  'id' | 'name' | 'description' | 'amountCents' | 'isDefault'
>;
type AgreementRow = Pick<
  FeeAgreement,
  'id' | 'name' | 'description' | 'mode' | 'value'
>;

export type MyFeeView = {
  dojoId: string;
  dojoName: string;
  plan: { name: string; amountCents: number } | null;
  agreement: { name: string; label: string } | null;
  amountCents: number | null;
  dueDay: number;
  /** The school takes online payments through its enabled providers. */
  canPay?: boolean;
  canManageMandate?: boolean;
  onlinePayment: boolean;
  paymentProviders?: Array<'MERCADOPAGO' | 'TUU'>;
  tuuTestMode?: boolean;
  autoPayAvailable?: boolean;
  autoPay: {
    id: string;
    status: 'PENDING' | 'AUTHORIZED';
    amountCents: number;
  } | null;
  dues: Array<{
    id: string;
    period: string | null;
    receipt?: { reference: string; provider: string; paidAt: Date } | null;
    label: string;
    amountCents: number;
    status: LedgerStatus;
    dueOn: string | null;
    overdue: boolean;
  }>;
};

@Injectable()
export class FeesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FeesService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const first = setTimeout(() => void this.runSweep(), FIRST_SWEEP_DELAY_MS);
    const every = setInterval(() => void this.runSweep(), SWEEP_EVERY_MS);
    first.unref();
    every.unref();
    this.timers.push(first, every);
  }

  onModuleDestroy() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  async overview(dojoId: string) {
    const period = chileMonth();
    const [dojo, plans, agreements, members, assigned, dues] =
      await Promise.all([
        this.dojoSettings(dojoId),
        this.plans(dojoId),
        this.agreements(dojoId),
        this.prisma.dojoMembership.findMany({
          where: { dojoId, role: DojoRole.STUDENT },
          select: { user: { select: { id: true, name: true } } },
          orderBy: { user: { name: 'asc' } },
        }),
        this.prisma.studentFee.findMany({ where: { dojoId } }),
        this.prisma.ledgerEntry.findMany({
          where: { dojoId, period, studentId: { not: null } },
          select: { studentId: true, status: true },
        }),
      ]);

    const defaultPlan = plans.find((p) => p.isDefault) ?? null;
    const planById = new Map(plans.map((p) => [p.id, p]));
    const agreementById = new Map(agreements.map((a) => [a.id, a]));
    const feeByStudent = new Map(assigned.map((f) => [f.userId, f]));
    const dueByStudent = new Map(dues.map((d) => [d.studentId!, d.status]));

    return {
      settings: {
        dueDay: dojo.feeDueDay,
        autoDues: dojo.feeAutoDues,
        duesFrom: dojo.feeDuesFrom,
      },
      configured: Boolean(defaultPlan),
      plans,
      agreements: agreements.map((a) => ({ ...a, label: agreementLabel(a) })),
      period,
      periodLabel: periodLabel(period),
      students: members.map(({ user }) => {
        const fee = feeByStudent.get(user.id);
        const plan = (fee?.planId && planById.get(fee.planId)) || defaultPlan;
        const agreement =
          (fee?.agreementId && agreementById.get(fee.agreementId)) || null;
        return {
          userId: user.id,
          name: user.name,
          planId: fee?.planId ?? null,
          agreementId: fee?.agreementId ?? null,
          amountCents: monthlyAmount(plan?.amountCents ?? null, agreement),
          dueStatus: dueByStudent.get(user.id) ?? null,
        };
      }),
    };
  }

  async isConfigured(dojoId: string) {
    const count = await this.prisma.feePlan.count({
      where: { dojoId, isDefault: true },
    });
    return { configured: count > 0 };
  }

  async updateSettings(dojoId: string, dto: FeeSettingsDto) {
    const dojo = await this.prisma.dojo.update({
      where: { id: dojoId },
      data: {
        ...(dto.dueDay != null ? { feeDueDay: dto.dueDay } : {}),
        ...(dto.autoDues != null ? { feeAutoDues: dto.autoDues } : {}),
      },
      select: { feeDueDay: true, feeAutoDues: true, feeDuesFrom: true },
    });
    return {
      dueDay: dojo.feeDueDay,
      autoDues: dojo.feeAutoDues,
      duesFrom: dojo.feeDuesFrom,
    };
  }

  async createPlan(dojoId: string, dto: FeePlanDto) {
    const { plan, hasDefault } = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`;
      const hasDefault =
        (await tx.feePlan.count({ where: { dojoId, isDefault: true } })) > 0;
      const isDefault = dto.isDefault === true || !hasDefault;
      if (isDefault) {
        await tx.feePlan.updateMany({
          where: { dojoId, isDefault: true },
          data: { isDefault: false },
        });
      }
      const plan = await tx.feePlan.create({
        data: {
          dojoId,
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          amountCents: dto.amountCents,
          isDefault,
        },
        select: PLAN_SELECT,
      });
      return { plan, hasDefault };
    });
    if (!hasDefault) await this.startAutoDues(dojoId);
    return plan;
  }

  async updatePlan(dojoId: string, planId: string, dto: FeePlanDto) {
    await this.findPlan(dojoId, planId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`;
      if (dto.isDefault) {
        await tx.feePlan.updateMany({
          where: { dojoId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.feePlan.update({
        where: { id: planId },
        data: {
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          amountCents: dto.amountCents,
          ...(dto.isDefault ? { isDefault: true } : {}),
        },
        select: PLAN_SELECT,
      });
    });
  }

  async removePlan(dojoId: string, planId: string) {
    const plan = await this.findPlan(dojoId, planId);
    if (plan.isDefault) {
      const others = await this.prisma.feePlan.count({
        where: { dojoId, id: { not: planId } },
      });
      if (others)
        throw new BadRequestException(
          'Marca otro plan como mensualidad general antes de borrar este',
        );
    }
    await this.prisma.feePlan.delete({ where: { id: planId } });
    return { ok: true };
  }

  async createAgreement(dojoId: string, dto: FeeAgreementDto) {
    this.assertAgreementValue(dto);
    const row = await this.prisma.feeAgreement.create({
      data: {
        dojoId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        mode: dto.mode,
        value: dto.value,
      },
      select: AGREEMENT_SELECT,
    });
    return { ...row, label: agreementLabel(row) };
  }

  async updateAgreement(
    dojoId: string,
    agreementId: string,
    dto: FeeAgreementDto,
  ) {
    this.assertAgreementValue(dto);
    await this.findAgreement(dojoId, agreementId);
    const row = await this.prisma.feeAgreement.update({
      where: { id: agreementId },
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        mode: dto.mode,
        value: dto.value,
      },
      select: AGREEMENT_SELECT,
    });
    return { ...row, label: agreementLabel(row) };
  }

  async removeAgreement(dojoId: string, agreementId: string) {
    await this.findAgreement(dojoId, agreementId);
    await this.prisma.feeAgreement.delete({ where: { id: agreementId } });
    return { ok: true };
  }

  async assignStudent(dojoId: string, studentId: string, dto: StudentFeeDto) {
    const member = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      select: { role: true },
    });
    if (member?.role !== DojoRole.STUDENT)
      throw new NotFoundException('Alumno no está en esta escuela');
    if (dto.planId) await this.findPlan(dojoId, dto.planId);
    if (dto.agreementId) await this.findAgreement(dojoId, dto.agreementId);

    const data = {
      ...(dto.planId !== undefined ? { planId: dto.planId } : {}),
      ...(dto.agreementId !== undefined
        ? { agreementId: dto.agreementId }
        : {}),
    };
    const row = await this.prisma.studentFee.upsert({
      where: { userId_dojoId: { userId: studentId, dojoId } },
      update: data,
      create: { userId: studentId, dojoId, ...data },
      select: { planId: true, agreementId: true },
    });
    const [plan, agreement] = await Promise.all([
      row.planId
        ? this.prisma.feePlan.findUnique({ where: { id: row.planId } })
        : this.prisma.feePlan.findFirst({ where: { dojoId, isDefault: true } }),
      row.agreementId
        ? this.prisma.feeAgreement.findUnique({
            where: { id: row.agreementId },
          })
        : null,
    ]);
    return {
      ...row,
      amountCents: monthlyAmount(plan?.amountCents ?? null, agreement),
    };
  }

  /**
   * Creates the pending monthly fee of every student who doesn't have one for the period.
   * Students whose amount is zero (full scholarship) are skipped.
   */
  async generateDues(
    dojoId: string,
    period = chileMonth(),
    createdById?: string,
  ) {
    const [dojo, plans, agreements, members, assigned, existing] =
      await Promise.all([
        this.prisma.dojo.findUnique({
          where: { id: dojoId },
          select: { feeDueDay: true, organizationId: true },
        }),
        this.plans(dojoId),
        this.agreements(dojoId),
        this.prisma.dojoMembership.findMany({
          where: { dojoId, role: DojoRole.STUDENT },
          select: { user: { select: { id: true, name: true } } },
        }),
        this.prisma.studentFee.findMany({ where: { dojoId } }),
        this.prisma.ledgerEntry.findMany({
          where: { dojoId, period, studentId: { not: null } },
          select: { studentId: true },
        }),
      ]);
    if (!dojo) throw new NotFoundException('Escuela no encontrada');
    const defaultPlan = plans.find((p) => p.isDefault);
    if (!defaultPlan)
      throw new BadRequestException(
        'Primero pon la mensualidad general de la escuela',
      );

    const author = createdById ?? (await this.schoolOwner(dojoId));
    if (!author) return { period, created: 0 };

    const planById = new Map(plans.map((p) => [p.id, p]));
    const agreementById = new Map(agreements.map((a) => [a.id, a]));
    const feeByStudent = new Map(assigned.map((f) => [f.userId, f]));
    const done = new Set(existing.map((e) => e.studentId));
    const label = periodLabel(period);
    const occurredOn = periodStart(period);
    const dueOn = dueDate(period, dojo.feeDueDay);

    const rows = members.flatMap(({ user }) => {
      if (done.has(user.id)) return [];
      const fee = feeByStudent.get(user.id);
      const plan = (fee?.planId && planById.get(fee.planId)) || defaultPlan;
      const agreement =
        (fee?.agreementId && agreementById.get(fee.agreementId)) || null;
      const amount = monthlyAmount(plan.amountCents, agreement);
      if (!amount) return [];
      return [
        {
          kind: LedgerKind.INCOME,
          status: LedgerStatus.PENDING,
          category: 'mensualidad',
          title: `Mensualidad ${label} · ${user.name}`.slice(0, 120),
          note:
            [plan.name, agreement?.name].filter(Boolean).join(' · ') || null,
          amountCents: amount,
          occurredOn,
          dueOn,
          dojoId,
          organizationId: dojo.organizationId,
          createdById: author,
          studentId: user.id,
          period,
        },
      ];
    });

    if (!rows.length) return { period, created: 0 };
    const result = await this.prisma.ledgerEntry.createMany({
      data: rows,
      skipDuplicates: true,
    });
    return { period, created: result.count };
  }

  /** What each school charges this student, with their latest monthly fees. */
  async listMine(studentId: string): Promise<MyFeeView[]> {
    const memberships = await this.prisma.dojoMembership.findMany({
      where: { userId: studentId, role: DojoRole.STUDENT },
      select: { dojo: { select: { id: true, name: true, feeDueDay: true } } },
    });
    if (!memberships.length) return [];
    const student = await this.prisma.user.findUniqueOrThrow({
      where: { id: studentId },
      select: { accessMode: true, birthDate: true },
    });
    const canPay = !guardianManaged(student);
    const dojoIds = memberships.map((m) => m.dojo.id);

    const [plans, fees, dues, online, mandates, tuu] = await Promise.all([
      this.prisma.feePlan.findMany({
        where: { dojoId: { in: dojoIds } },
        select: { ...PLAN_SELECT, dojoId: true },
      }),
      this.prisma.studentFee.findMany({
        where: { userId: studentId, dojoId: { in: dojoIds } },
        include: { plan: true, agreement: true },
      }),
      this.prisma.ledgerEntry.findMany({
        where: {
          studentId,
          kind: LedgerKind.INCOME,
          dojoId: { in: dojoIds },
          status: { not: LedgerStatus.CANCELLED },
        },
        orderBy: [{ status: 'asc' }, { occurredOn: 'desc' }],
        select: {
          id: true,
          dojoId: true,
          period: true,
          title: true,
          amountCents: true,
          status: true,
          dueOn: true,
          checkouts: {
            where: {
              status: 'PAID',
              testMode: false,
              paymentStatus: { not: 'completed_requires_review' },
            },
            orderBy: { updatedAt: 'desc' },
            take: 1,
            select: {
              id: true,
              groupId: true,
              provider: true,
              updatedAt: true,
            },
          },
        },
      }),
      isMarketplaceEnabled()
        ? this.prisma.dojoPaymentAccount.findMany({
            where: { dojoId: { in: dojoIds } },
            select: { dojoId: true },
          })
        : [],
      this.prisma.feeMandate.findMany({
        where: {
          studentId,
          dojoId: { in: dojoIds },
          status: {
            in: [FeeMandateStatus.PENDING, FeeMandateStatus.AUTHORIZED],
          },
        },
        select: { id: true, dojoId: true, status: true, amountCents: true },
      }),
      TUU_AVAILABLE
        ? this.prisma.dojoTuuAccount.findMany({
            where: { dojoId: { in: dojoIds }, enabled: true },
            select: { dojoId: true, environment: true },
          })
        : ([] as Array<{ dojoId: string; environment: string }>),
    ]);
    const onlineDojos = new Set(online.map((o) => o.dojoId));
    const today = todayKey();

    return memberships.flatMap(({ dojo }) => {
      const fee = fees.find((f) => f.dojoId === dojo.id);
      const plan =
        fee?.plan ??
        plans.find((p) => p.dojoId === dojo.id && p.isDefault) ??
        null;
      const agreement = fee?.agreement ?? null;
      const amount = monthlyAmount(plan?.amountCents ?? null, agreement);
      if (amount == null && !dues.some((d) => d.dojoId === dojo.id)) return [];
      return [
        {
          dojoId: dojo.id,
          dojoName: dojo.name,
          plan: plan
            ? { name: plan.name, amountCents: plan.amountCents }
            : null,
          agreement: agreement
            ? { name: agreement.name, label: agreementLabel(agreement) }
            : null,
          amountCents: amount,
          dueDay: dojo.feeDueDay,
          onlinePayment:
            onlineDojos.has(dojo.id) || tuu.some((t) => t.dojoId === dojo.id),
          autoPayAvailable: onlineDojos.has(dojo.id),
          paymentProviders: [
            ...(onlineDojos.has(dojo.id) ? ['MERCADOPAGO' as const] : []),
            ...(tuu.some((t) => t.dojoId === dojo.id) ? ['TUU' as const] : []),
          ],
          tuuTestMode: tuu.some(
            (t) => t.dojoId === dojo.id && t.environment === 'sandbox',
          ),
          canPay,
          canManageMandate: canPay,
          autoPay: (() => {
            const mandate = mandates.find((m) => m.dojoId === dojo.id);
            return mandate
              ? {
                  id: mandate.id,
                  status: mandate.status as 'PENDING' | 'AUTHORIZED',
                  amountCents: mandate.amountCents,
                }
              : null;
          })(),
          dues: dues
            .filter((d) => d.dojoId === dojo.id)
            .filter(
              (d, _index, rows) =>
                d.status === LedgerStatus.PENDING ||
                rows
                  .filter((r) => r.status !== LedgerStatus.PENDING)
                  .indexOf(d) < RECENT_DUES,
            )
            .map((d) => ({
              id: d.id,
              period: d.period,
              label: d.period ? periodLabel(d.period) : d.title,
              receipt: d.checkouts?.[0]
                ? {
                    reference: d.checkouts[0].groupId ?? d.checkouts[0].id,
                    provider: d.checkouts[0].provider,
                    paidAt: d.checkouts[0].updatedAt,
                  }
                : null,
              amountCents: d.amountCents,
              status: d.status,
              dueOn: d.dueOn ? dayKey(d.dueOn) : null,
              overdue: isOverdue(d.status, d.dueOn, today),
            })),
        },
      ];
    });
  }

  private async runSweep() {
    try {
      const period = chileMonth();
      const dojos = await this.prisma.dojo.findMany({
        where: {
          feeAutoDues: true,
          feeDuesFrom: { not: null, lte: period },
          feePlans: { some: { isDefault: true } },
        },
        select: { id: true },
      });
      let created = 0;
      for (const dojo of dojos) {
        created += (await this.generateDues(dojo.id, period)).created;
      }
      if (created)
        this.logger.log(`Monthly fees ${period}: ${created} created`);
    } catch (err) {
      this.logger.warn(
        `Monthly fee sweep failed: ${(err as Error)?.message ?? err}`,
      );
    }
  }

  /** Automatic fees start next month so they don't duplicate what the school already wrote down. */
  private async startAutoDues(dojoId: string) {
    await this.prisma.dojo.updateMany({
      where: { id: dojoId, feeDuesFrom: null },
      data: { feeDuesFrom: nextMonth(chileMonth()) },
    });
  }

  private async schoolOwner(dojoId: string) {
    const staff = await this.prisma.dojoMembership.findFirst({
      where: {
        dojoId,
        role: { in: [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR] },
      },
      orderBy: [{ role: 'desc' }, { createdAt: 'asc' }],
      select: { userId: true },
    });
    return staff?.userId ?? null;
  }

  private async dojoSettings(dojoId: string) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { feeDueDay: true, feeAutoDues: true, feeDuesFrom: true },
    });
    if (!dojo) throw new NotFoundException('Escuela no encontrada');
    return dojo;
  }

  private plans(dojoId: string): Promise<PlanRow[]> {
    return this.prisma.feePlan.findMany({
      where: { dojoId },
      orderBy: [
        { isDefault: 'desc' },
        { amountCents: 'desc' },
        { name: 'asc' },
      ],
      select: PLAN_SELECT,
    });
  }

  private agreements(dojoId: string): Promise<AgreementRow[]> {
    return this.prisma.feeAgreement.findMany({
      where: { dojoId },
      orderBy: { name: 'asc' },
      select: AGREEMENT_SELECT,
    });
  }

  private async findPlan(dojoId: string, planId: string) {
    const plan = await this.prisma.feePlan.findFirst({
      where: { id: planId, dojoId },
    });
    if (!plan) throw new NotFoundException('Plan no existe en esta escuela');
    return plan;
  }

  private async findAgreement(dojoId: string, agreementId: string) {
    const row = await this.prisma.feeAgreement.findFirst({
      where: { id: agreementId, dojoId },
    });
    if (!row) throw new NotFoundException('Convenio no existe en esta escuela');
    return row;
  }

  private assertAgreementValue(dto: FeeAgreementDto) {
    if (dto.mode === 'PERCENT_OFF' && (dto.value < 1 || dto.value > 100)) {
      throw new BadRequestException('El descuento debe ser entre 1% y 100%');
    }
    if (dto.mode === 'AMOUNT_OFF' && dto.value < 1) {
      throw new BadRequestException('El descuento debe ser mayor a cero');
    }
  }
}

const PLAN_SELECT = {
  id: true,
  name: true,
  description: true,
  amountCents: true,
  isDefault: true,
} as const;

const AGREEMENT_SELECT = {
  id: true,
  name: true,
  description: true,
  mode: true,
  value: true,
} as const;
