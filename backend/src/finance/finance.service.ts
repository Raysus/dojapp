import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DojoRole,
  ExamCallStatus,
  LedgerKind,
  LedgerStatus,
  PaymentStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { BillingService } from '../billing/billing.service';
import { approachingStudentCap } from '../billing/plans.catalog';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import { categoryLabel, isLedgerCategory } from './finance.catalog';
import {
  currentMonth,
  dayKey,
  isOverdue,
  monthRange,
  nextPlanChargeOn,
  parseDay,
  todayKey,
} from './finance.util';
import { AuditService } from '../audit/audit.service';
import {
  CreateLedgerDto,
  ListLedgerQueryDto,
  UpdateLedgerDto,
} from './dto/ledger.dto';

type FinanceScope = {
  dojoId: string;
  dojoName: string;
  organization: { id: string; name: string } | null;
  dojoIds: string[];
  scope: 'dojo' | 'organization';
};

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly billing: BillingService,
    private readonly audit: AuditService,
  ) {}

  async forecast(dojoId: string, userId: string, scope: FinanceScope['scope']) {
    const authorized = await this.resolveScope(dojoId, userId, scope);
    const from = nowInChile().date;
    const until = addDays(from, 29);
    const where = {
      dojoId: { in: authorized.dojoIds },
      status: LedgerStatus.PENDING,
      currency: 'CLP',
    };
    const [scheduled, overdue, undated] = await this.prisma.$transaction(
      [
        this.prisma.ledgerEntry.groupBy({
          by: ['dueOn', 'kind'],
          where: {
            ...where,
            dueOn: { gte: parseDay(from), lte: parseDay(until) },
          },
          _sum: { amountCents: true },
          orderBy: { dueOn: 'asc' },
        }),
        this.prisma.ledgerEntry.groupBy({
          by: ['kind'],
          where: { ...where, dueOn: { lt: parseDay(from) } },
          _sum: { amountCents: true },
        }),
        this.prisma.ledgerEntry.groupBy({
          by: ['kind'],
          where: { ...where, dueOn: null },
          _sum: { amountCents: true },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const amountsByDate = new Map<string, typeof scheduled>();
    for (const row of scheduled) {
      if (!row.dueOn) continue;
      const date = dayKey(row.dueOn);
      const amounts = amountsByDate.get(date) ?? [];
      amounts.push(row);
      amountsByDate.set(date, amounts);
    }
    return {
      scope: authorized.scope,
      from,
      until,
      scheduled: forecastAmounts(scheduled),
      overdue: forecastAmounts(overdue),
      undated: forecastAmounts(undated),
      days: Array.from(amountsByDate, ([date, rows]) => ({
        date,
        ...forecastAmounts(rows),
      })),
    };
  }

  async summary(dojoId: string, userId: string, query: ListLedgerQueryDto) {
    const scope = await this.resolveScope(
      dojoId,
      userId,
      query.scope ?? 'dojo',
    );
    const month = query.month ?? currentMonth();
    const { from, to } = monthRange(month);
    const today = todayKey();

    const [entries, pendingExams, usage, attendance] = await Promise.all([
      this.prisma.ledgerEntry.findMany({
        where: {
          dojoId: { in: scope.dojoIds },
          status: { not: LedgerStatus.CANCELLED },
        },
        select: {
          id: true,
          kind: true,
          status: true,
          amountCents: true,
          occurredOn: true,
          dueOn: true,
          title: true,
        },
      }),
      this.prisma.examCall.count({
        where: {
          dojoId: { in: scope.dojoIds },
          status: ExamCallStatus.PENDING,
        },
      }),
      this.billing.getUsage(dojoId),
      this.attendanceAvg(scope.dojoIds),
    ]);

    const inMonth = entries.filter((item) => {
      const key = dayKey(item.occurredOn);
      return key >= dayKey(from) && key <= dayKey(to);
    });

    const paidIncome = sum(
      inMonth.filter(
        (item) =>
          item.kind === LedgerKind.INCOME && item.status === LedgerStatus.PAID,
      ),
    );
    const paidExpense = sum(
      inMonth.filter(
        (item) =>
          item.kind === LedgerKind.EXPENSE && item.status === LedgerStatus.PAID,
      ),
    );
    const pendingIncome = sum(
      entries.filter(
        (item) =>
          item.kind === LedgerKind.INCOME &&
          item.status === LedgerStatus.PENDING,
      ),
    );
    const pendingExpense = sum(
      entries.filter(
        (item) =>
          item.kind === LedgerKind.EXPENSE &&
          item.status === LedgerStatus.PENDING,
      ),
    );
    const overdue = entries.filter((item) =>
      isOverdue(item.status, item.dueOn, today),
    );
    const upcoming = entries
      .filter((item) => item.status === LedgerStatus.PENDING && item.dueOn)
      .filter((item) => {
        const due = dayKey(item.dueOn!);
        return due >= today && due <= addDays(today, 14);
      })
      .sort((a, b) => dayKey(a.dueOn!).localeCompare(dayKey(b.dueOn!)))
      .slice(0, 8);

    const notices = this.buildNotices({
      overdue,
      upcoming,
      usage,
      pendingExams,
      today,
    });

    return {
      scope: scope.scope,
      dojo: { id: scope.dojoId, name: scope.dojoName },
      organization: scope.organization,
      month,
      kpis: {
        incomePaidCents: paidIncome,
        expensePaidCents: paidExpense,
        balanceCents: paidIncome - paidExpense,
        pendingIncomeCents: pendingIncome,
        pendingExpenseCents: pendingExpense,
        overdueCount: overdue.length,
        overdueCents: sum(overdue),
        students: usage.used,
        studentCap: usage.cap,
        pendingExams,
        attendanceAvg: attendance,
      },
      plan: {
        name: usage.planName,
        priceCents: usage.priceCents,
        currency: usage.currency,
        requiresQuote: usage.requiresQuote,
        status: usage.status,
        nextChargeOn:
          usage.priceCents > 0 && !usage.requiresQuote
            ? dayKey(nextPlanChargeOn(await this.planStartedAt(dojoId)))
            : null,
      },
      notices,
      upcoming: upcoming.map((item) => ({
        id: item.id,
        title: item.title,
        kind: item.kind,
        amountCents: item.amountCents,
        dueOn: dayKey(item.dueOn!),
        overdue: isOverdue(item.status, item.dueOn, today),
      })),
    };
  }

  async list(dojoId: string, userId: string, query: ListLedgerQueryDto) {
    const scope = await this.resolveScope(
      dojoId,
      userId,
      query.scope ?? 'dojo',
    );
    const month = query.month ?? currentMonth();
    const { from, to } = monthRange(month);
    const today = todayKey();

    const rows = await this.prisma.ledgerEntry.findMany({
      where: {
        dojoId: { in: scope.dojoIds },
        ...(query.kind ? { kind: query.kind } : {}),
        occurredOn: { gte: from, lte: to },
      },
      include: { dojo: { select: { id: true, name: true } } },
      orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }],
    });

    return {
      month,
      scope: scope.scope,
      items: rows.map((row) => this.toPublic(row, today)),
    };
  }

  async create(dojoId: string, userId: string, dto: CreateLedgerDto) {
    await this.assertStaff(userId, dojoId);
    if (!isLedgerCategory(dto.kind, dto.category)) {
      throw new BadRequestException('Categoría inválida');
    }

    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { id: true, organizationId: true },
    });
    if (!dojo) throw new NotFoundException('Dojo no existe');

    if (dto.studentId) {
      if (
        dto.kind !== LedgerKind.INCOME ||
        !['inscripcion', 'examen'].includes(dto.category)
      )
        throw new BadRequestException(
          'Asocia alumnos a cobros de inscripción o examen. Las mensualidades se generan desde Mensualidades.',
        );
      await this.authz.assertStudentInDojo(dto.studentId, dojoId);
    }

    const occurredOn = parseDay(dto.occurredOn ?? todayKey());
    const dueOn = dto.dueOn ? parseDay(dto.dueOn) : null;
    const paid = dto.paid === true;

    const row = await this.prisma.ledgerEntry.create({
      data: {
        kind: dto.kind,
        studentId: dto.studentId,
        status: paid ? LedgerStatus.PAID : LedgerStatus.PENDING,
        category: dto.category,
        title: dto.title.trim(),
        note: dto.note?.trim() || null,
        amountCents: dto.amountCents,
        occurredOn,
        dueOn,
        paidOn: paid ? occurredOn : null,
        dojoId,
        organizationId: dojo.organizationId,
        createdById: userId,
      },
      include: { dojo: { select: { id: true, name: true } } },
    });
    this.audit.record({
      dojoId,
      actorId: userId,
      action: 'ledger.create',
      entity: 'ledger',
      entityId: row.id,
      summary: `Creó ${row.kind === LedgerKind.INCOME ? 'ingreso' : 'gasto'}: ${row.title} (${row.amountCents})`,
    });

    return this.toPublic(row);
  }

  async update(
    dojoId: string,
    entryId: string,
    userId: string,
    dto: UpdateLedgerDto,
  ) {
    const role = await this.assertStaff(userId, dojoId);
    const existing = await this.prisma.ledgerEntry.findFirst({
      where: { id: entryId, dojoId },
    });
    if (!existing) throw new NotFoundException('Movimiento no existe');
    const touchesMoney =
      (dto.status !== undefined && dto.status !== existing.status) ||
      (dto.amountCents !== undefined &&
        dto.amountCents !== existing.amountCents);
    if (
      touchesMoney &&
      role === DojoRole.INSTRUCTOR &&
      (await this.paidOnline(entryId))
    ) {
      throw new ForbiddenException(
        'Esta mensualidad se pagó en línea. Solo el profesor a cargo puede cambiar su estado o monto.',
      );
    }

    const status = dto.status ?? existing.status;
    const occurredOn = dto.occurredOn
      ? parseDay(dto.occurredOn)
      : existing.occurredOn;
    const dueOn = dto.dueOn ? parseDay(dto.dueOn) : existing.dueOn;
    const paidOn =
      status === LedgerStatus.PAID
        ? (existing.paidOn ?? parseDay(todayKey()))
        : status === LedgerStatus.PENDING
          ? null
          : existing.paidOn;

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id" = ${entryId} FOR UPDATE`;
      const current = await tx.ledgerEntry.findFirst({
        where: { id: entryId, dojoId },
      });
      if (
        !current ||
        current.status !== existing.status ||
        current.amountCents !== existing.amountCents
      )
        throw new BadRequestException(
          'El cobro cambió. Actualiza la página antes de editarlo.',
        );
      if (
        touchesMoney &&
        (await tx.bankAllocation.count({
          where: { OR: [{ entryId }, { paymentEntryId: entryId }] },
        }))
      )
        throw new BadRequestException(
          'Este movimiento tiene conciliaciones bancarias. Gestiona el saldo restante desde Pagos por familia para conservar los comprobantes.',
        );
      if (
        touchesMoney &&
        (current.parentChargeId ||
          (await tx.familyLedgerAdjustment.count({ where: { entryId } })))
      )
        throw new BadRequestException(
          'Este cobro tiene abonos o descuentos familiares. Registra los cambios desde Pagos por familia para conservar su historial.',
        );
      if (
        touchesMoney &&
        (await tx.feeCheckout.count({
          where: {
            entryId,
            reconciledAt: null,
            testMode: false,
            OR: [
              { status: PaymentStatus.PENDING },
              {
                paymentStatus: {
                  in: ['requires_review', 'completed_requires_review'],
                },
              },
            ],
          },
        }))
      )
        throw new BadRequestException(
          'Hay un pago en línea pendiente de conciliación. Confirma su resultado antes de modificar el monto o estado.',
        );
      return tx.ledgerEntry.update({
        where: { id: entryId },
        data: {
          status,
          title: dto.title?.trim() ?? existing.title,
          note:
            dto.note === undefined ? existing.note : dto.note.trim() || null,
          amountCents: dto.amountCents ?? existing.amountCents,
          occurredOn,
          dueOn,
          paidOn,
        },
        include: { dojo: { select: { id: true, name: true } } },
      });
    });
    this.audit.record({
      dojoId,
      actorId: userId,
      action: 'ledger.update',
      entity: 'ledger',
      entityId: entryId,
      summary: `Cambió ${existing.title}: ${existing.status} → ${row.status}`,
    });

    return this.toPublic(row);
  }

  async remove(dojoId: string, entryId: string, userId: string) {
    const role = await this.assertStaff(userId, dojoId);
    const existing = await this.prisma.ledgerEntry.findFirst({
      where: { id: entryId, dojoId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Movimiento no existe');
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "LedgerEntry" WHERE "id" = ${entryId} FOR UPDATE`;
      if (
        await tx.bankAllocation.count({
          where: { OR: [{ entryId }, { paymentEntryId: entryId }] },
        })
      )
        throw new BadRequestException(
          'Este movimiento tiene conciliaciones bancarias y no se puede borrar.',
        );
      const familyEntry = await tx.ledgerEntry.findUnique({
        where: { id: entryId },
        select: {
          parentChargeId: true,
          adjustmentHistory: { select: { id: true }, take: 1 },
          paymentParts: { select: { id: true }, take: 1 },
        },
      });
      if (
        familyEntry?.parentChargeId ||
        familyEntry?.adjustmentHistory.length ||
        familyEntry?.paymentParts.length
      )
        throw new BadRequestException(
          'Este movimiento tiene un historial familiar y no se puede borrar.',
        );
      if (
        await tx.feeCheckout.count({
          where: {
            entryId,
            OR: [
              { provider: 'TUU' },
              { groupId: { not: null } },
              { status: PaymentStatus.PENDING, testMode: false },
            ],
          },
        })
      )
        throw new BadRequestException(
          'Este cobro tiene intentos de pago que deben conservarse para conciliación; no se puede borrar.',
        );
      // Retain the existing restriction for settled Mercado Pago payments.
      if (
        role !== UserRole.ADMIN &&
        (await tx.feeCheckout.count({
          where: { entryId, status: PaymentStatus.PAID, testMode: false },
        }))
      )
        throw new ForbiddenException(
          'Esta mensualidad se pagó en línea y no se puede borrar. Revisa la devolución y conciliación con el proveedor de pago.',
        );
      await tx.ledgerEntry.delete({ where: { id: entryId } });
    });
    this.audit.record({
      dojoId,
      actorId: userId,
      action: 'ledger.delete',
      entity: 'ledger',
      entityId: entryId,
      summary: 'Borró un movimiento de la caja',
    });
    return { ok: true };
  }

  private async paidOnline(entryId: string) {
    const count = await this.prisma.feeCheckout.count({
      where: { entryId, status: PaymentStatus.PAID, testMode: false },
    });
    return count > 0;
  }

  private async assertStaff(
    userId: string,
    dojoId: string,
  ): Promise<DojoRole | typeof UserRole.ADMIN> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (user?.role === UserRole.ADMIN) return UserRole.ADMIN;
    const membership = await this.authz.assertDojoRole(userId, dojoId, [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
    return membership.role;
  }

  private async resolveScope(
    dojoId: string,
    userId: string,
    scope: 'dojo' | 'organization',
  ): Promise<FinanceScope> {
    await this.assertStaff(userId, dojoId);

    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: {
        id: true,
        name: true,
        organizationId: true,
        organization: { select: { id: true, name: true } },
      },
    });
    if (!dojo) throw new NotFoundException('Dojo no existe');

    if (scope !== 'organization' || !dojo.organizationId) {
      return {
        dojoId: dojo.id,
        dojoName: dojo.name,
        organization: dojo.organization,
        dojoIds: [dojo.id],
        scope: 'dojo',
      };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });

    if (user?.role === UserRole.ADMIN) {
      const orgDojos = await this.prisma.dojo.findMany({
        where: { organizationId: dojo.organizationId },
        select: { id: true },
      });
      return {
        dojoId: dojo.id,
        dojoName: dojo.name,
        organization: dojo.organization,
        dojoIds: orgDojos.map((item) => item.id),
        scope: 'organization',
      };
    }

    const memberships = await this.prisma.dojoMembership.findMany({
      where: {
        userId,
        role: { in: [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR] },
        dojo: { organizationId: dojo.organizationId },
      },
      select: { dojoId: true },
    });

    const dojoIds = [...new Set(memberships.map((item) => item.dojoId))];
    return {
      dojoId: dojo.id,
      dojoName: dojo.name,
      organization: dojo.organization,
      dojoIds: dojoIds.length ? dojoIds : [dojo.id],
      scope: 'organization',
    };
  }

  private async planStartedAt(dojoId: string) {
    const sub = await this.prisma.dojoSubscription.findUnique({
      where: { dojoId },
      select: { startedAt: true },
    });
    return sub?.startedAt ?? new Date();
  }

  private async attendanceAvg(dojoIds: string[]) {
    const [classes, present, students] = await Promise.all([
      this.prisma.attendance.groupBy({
        by: ['dojoId', 'date'],
        where: { dojoId: { in: dojoIds } },
      }),
      this.prisma.attendance.count({
        where: { dojoId: { in: dojoIds }, present: true },
      }),
      this.prisma.dojoMembership.count({
        where: { dojoId: { in: dojoIds }, role: DojoRole.STUDENT },
      }),
    ]);
    const classDays = classes.length;
    if (!classDays || !students) return 0;
    return Math.round((present / (classDays * students)) * 100);
  }

  private buildNotices(input: {
    overdue: Array<{
      id: string;
      title: string;
      amountCents: number;
      dueOn: Date | null;
    }>;
    upcoming: Array<{
      id: string;
      title: string;
      amountCents: number;
      dueOn: Date | null;
    }>;
    usage: Awaited<ReturnType<BillingService['getUsage']>>;
    pendingExams: number;
    today: string;
  }) {
    const notices: Array<{
      tone: 'warning' | 'info';
      title: string;
      text: string;
    }> = [];

    if (input.overdue.length) {
      notices.push({
        tone: 'warning',
        title: `${input.overdue.length} pago${input.overdue.length === 1 ? '' : 's'} vencido${input.overdue.length === 1 ? '' : 's'}`,
        text: 'Hay fechas de pago que ya pasaron y siguen pendientes en la caja.',
      });
    }

    if (input.usage.status === 'PAST_DUE') {
      notices.push({
        tone: 'warning',
        title: 'Plan con pago atrasado',
        text: `El plan ${input.usage.planName} figura como atrasado. Revisa el cobro del mes.`,
      });
    } else if (input.usage.priceCents > 0 && !input.usage.requiresQuote) {
      notices.push({
        tone: 'info',
        title: `Plan ${input.usage.planName}`,
        text: `El plan de la sede es ${input.usage.priceCents.toLocaleString('es-CL')} CLP al mes. Anótalo como gasto el día que lo pagues.`,
      });
    }

    if (
      approachingStudentCap(input.usage.used, input.usage.cap) ||
      input.usage.atCap
    ) {
      notices.push({
        tone: 'warning',
        title: input.usage.atCap
          ? 'Cupo de alumnos completo'
          : 'Cupo de alumnos cerca del límite',
        text: `${input.usage.used}${input.usage.cap != null ? ` / ${input.usage.cap}` : ''} alumnos en lista.`,
      });
    }

    if (input.pendingExams) {
      notices.push({
        tone: 'info',
        title: `${input.pendingExams} examen${input.pendingExams === 1 ? '' : 'es'} pendiente${input.pendingExams === 1 ? '' : 's'}`,
        text: 'Hay convocatorias sin resultado. El aprobado cambia el grado.',
      });
    }

    if (input.upcoming.length && !input.overdue.length) {
      notices.push({
        tone: 'info',
        title: 'Pagos en los próximos 14 días',
        text: input.upcoming
          .slice(0, 3)
          .map((item) => `${item.title} (${dayKey(item.dueOn!)})`)
          .join(' · '),
      });
    }

    return notices;
  }

  private toPublic(
    row: {
      id: string;
      kind: LedgerKind;
      status: LedgerStatus;
      category: string;
      title: string;
      note: string | null;
      amountCents: number;
      currency: string;
      occurredOn: Date;
      dueOn: Date | null;
      paidOn: Date | null;
      dojoId: string;
      dojo?: { id: string; name: string };
    },
    today = todayKey(),
  ) {
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      category: row.category,
      categoryLabel: categoryLabel(row.kind, row.category),
      title: row.title,
      note: row.note,
      amountCents: row.amountCents,
      currency: row.currency,
      occurredOn: dayKey(row.occurredOn),
      dueOn: row.dueOn ? dayKey(row.dueOn) : null,
      paidOn: row.paidOn ? dayKey(row.paidOn) : null,
      overdue: isOverdue(row.status, row.dueOn, today),
      dojo: row.dojo ?? { id: row.dojoId, name: '' },
    };
  }
}

function sum(items: Array<{ amountCents: number }>) {
  return items.reduce((acc, item) => acc + item.amountCents, 0);
}

function forecastAmounts(
  rows: Array<{ kind: LedgerKind; _sum: { amountCents: number | null } }>,
) {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const row of rows) {
    if (row.kind === LedgerKind.INCOME)
      incomeCents += row._sum.amountCents ?? 0;
    else expenseCents += row._sum.amountCents ?? 0;
  }
  return { incomeCents, expenseCents, netCents: incomeCents - expenseCents };
}

function addDays(day: string, days: number) {
  const date = parseDay(day);
  date.setUTCDate(date.getUTCDate() + days);
  return dayKey(date);
}
