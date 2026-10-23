import {
  calendarChanges,
  sessionOverride,
} from '../school-operations/class-calendar';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import {
  isLedgerCategory,
  INCOME_CATEGORIES,
  EXPENSE_CATEGORIES,
} from '../finance/finance.catalog';
import { monthRange } from '../finance/finance.util';
import { nowInChile } from '../schedule/schedule.util';
import {
  BudgetDto,
  CycleDto,
  CycleReviewDto,
  LoanDto,
  ReturnDto,
  StockDto,
} from './management.dto';
@Injectable()
export class ManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}
  private date(value: string, future = false) {
    const d = new Date(value);
    if (
      !Number.isFinite(d.getTime()) ||
      d.toISOString().slice(0, 10) !== value ||
      (future &&
        (value < nowInChile().date ||
          d.getTime() > new Date(nowInChile().date).getTime() + 366 * 86400000))
    )
      throw new BadRequestException(
        'Revisa la fecha; debe estar dentro del próximo año',
      );
    return d;
  }
  private text(v: string, min = 2) {
    v = v.trim();
    if (v.length < min)
      throw new BadRequestException('Completa los textos solicitados');
    return v;
  }
  private async staff(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
    professor = false,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${actorId} FOR SHARE`;
    const m = await tx.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId } },
    });
    if (
      !m ||
      !(professor ? ['PROFESSOR'] : ['PROFESSOR', 'INSTRUCTOR']).includes(
        m.role,
      )
    )
      throw new ForbiddenException('No tienes permisos en esta escuela');
    return m;
  }
  private audit(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
    entity: string,
    entityId: string,
    action: string,
  ) {
    return tx.auditEvent.create({
      data: { dojoId, actorId, entity, entityId, action, summary: action },
    });
  }
  async cycles(dojoId: string, actorId: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const rows = await this.prisma.trainingCycle.findMany({
      where: { dojoId },
      orderBy: { startDate: 'desc' },
      take: 100,
      include: { sessions: { orderBy: { date: 'asc' } } },
    });
    const slots = await this.prisma.classSlot.findMany({
      where: { dojoId },
      select: { id: true, name: true },
    });
    const plans = await this.prisma.lessonPlan.findMany({
      where: { dojoId },
      select: { id: true, title: true },
    });
    return rows.map((r) => ({
      ...r,
      sessions: r.sessions.map((s) => ({
        ...s,
        className:
          slots.find((c) => c.id === s.slotId)?.name ?? 'Clase archivada',
        planName: plans.find((p) => p.id === s.planId)?.title ?? null,
      })),
    }));
  }
  async createCycle(dojoId: string, actorId: string, dto: CycleDto) {
    const startDate = this.date(dto.startDate, true);
    return this.prisma.$transaction(async (tx) => {
      await this.staff(tx, dojoId, actorId);
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "id"=${dto.slotId} AND "dojoId"=${dojoId} FOR UPDATE`;
      const slot = await tx.classSlot.findFirst({
        where: { id: dto.slotId, dojoId, archivedAt: null },
      });
      if (!slot || slot.weekday !== (startDate.getUTCDay() || 7))
        throw new BadRequestException(
          'Elige el primer día que corresponda a la clase',
        );
      const ids = [
        ...new Set(dto.weeks.flatMap((w) => (w.planId ? [w.planId] : []))),
      ];
      if (
        (await tx.lessonPlan.count({
          where: { dojoId, id: { in: ids }, archivedAt: null },
        })) !== ids.length
      )
        throw new BadRequestException('Un plan ya no está disponible');
      const endDate = new Date(
        startDate.getTime() + (dto.weeks.length - 1) * 7 * 86400000,
      );
      const row = await tx.trainingCycle.create({
        data: {
          dojoId,
          title: this.text(dto.title, 3),
          objective: this.text(dto.objective, 5),
          startDate,
          endDate,
          sessions: {
            create: dto.weeks.map((w, i) => ({
              slotId: dto.slotId,
              date: new Date(startDate.getTime() + i * 7 * 86400000),
              focus: this.text(w.focus, 3),
              planId: w.planId ?? null,
            })),
          },
        },
      });
      await this.audit(
        tx,
        dojoId,
        actorId,
        'TrainingCycle',
        row.id,
        'CYCLE_CREATED',
      );
      return { id: row.id };
    });
  }
  async applyCycle(dojoId: string, actorId: string, id: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await this.staff(tx, dojoId, actorId);
        const cycle = await tx.trainingCycle.findFirst({
          where: { id, dojoId, archivedAt: null },
          include: { sessions: true },
        });
        if (!cycle) throw new NotFoundException('Ciclo no disponible');
        await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${dojoId} ORDER BY "id" FOR UPDATE`;
        let applied = 0,
          skipped = 0;
        for (const session of cycle.sessions) {
          if (
            !session.planId ||
            session.date.toISOString().slice(0, 10) < nowInChile().date
          ) {
            skipped++;
            continue;
          }
          const slot = await tx.classSlot.findFirst({
            where: {
              id: session.slotId,
              dojoId,
              archivedAt: null,
              weekday: session.date.getUTCDay() || 7,
            },
          });
          const cancelled = await tx.classException.findFirst({
            where: {
              dojoId,
              date: session.date,
              active: true,
              status: 'CANCELLED',
              slotId: { in: ['', session.slotId] },
            },
          });
          const effective = slot
            ? sessionOverride(
                slot,
                session.date.toISOString().slice(0, 10),
                await calendarChanges(
                  tx,
                  [dojoId],
                  session.date.toISOString().slice(0, 10),
                  session.date.toISOString().slice(0, 10),
                ),
              )
            : null;
          if (
            !slot ||
            cancelled ||
            !effective ||
            (session.date.toISOString().slice(0, 10) === nowInChile().date &&
              effective.startTime <= nowInChile().time)
          ) {
            skipped++;
            continue;
          }
          if (
            !(await tx.lessonPlan.findFirst({
              where: { id: session.planId, dojoId, archivedAt: null },
            }))
          )
            throw new ConflictException(
              'Un plan fue archivado. Revisa el ciclo.',
            );
          const key = { dojoId, slotId: session.slotId, date: session.date };
          const existing = await tx.classPlanDay.findUnique({
            where: { dojoId_slotId_date: key },
          });
          if (existing && existing.planId !== session.planId)
            throw new ConflictException(
              `La clase del ${session.date.toISOString().slice(0, 10)} ya tiene otro plan. Revísalo desde la asistencia antes de aplicar el ciclo.`,
            );
          if (!existing) {
            await tx.classPlanDay.create({
              data: { ...key, planId: session.planId },
            });
            applied++;
          }
        }
        await this.audit(
          tx,
          dojoId,
          actorId,
          'TrainingCycle',
          id,
          'CYCLE_APPLIED',
        );
        return { applied, skipped };
      },
      { timeout: 15000 },
    );
  }
  async reviewSession(
    dojoId: string,
    actorId: string,
    id: string,
    dto: CycleReviewDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.staff(tx, dojoId, actorId);
      const row = await tx.cycleSession.findFirst({
        where: { id, cycle: { dojoId, archivedAt: null } },
      });
      if (!row) throw new NotFoundException('Sesión no disponible');
      if (row.updatedAt.toISOString() !== dto.expectedUpdatedAt)
        throw new ConflictException('La sesión cambió. Actualiza el ciclo.');
      if (
        dto.complete &&
        row.date.toISOString().slice(0, 10) > nowInChile().date
      )
        throw new BadRequestException(
          'Registra la realización después de la sesión',
        );
      if (
        dto.planId &&
        dto.planId !== row.planId &&
        !(await tx.lessonPlan.findFirst({
          where: { id: dto.planId, dojoId, archivedAt: null },
        }))
      )
        throw new BadRequestException('El plan no está disponible');
      await tx.cycleSession.update({
        where: { id },
        data: {
          ...(dto.focus !== undefined
            ? { focus: this.text(dto.focus, 3) }
            : {}),
          ...(dto.planId !== undefined ? { planId: dto.planId } : {}),
          completedAt: dto.complete ? (row.completedAt ?? new Date()) : null,
          note: dto.note.trim(),
        },
      });
      await this.audit(
        tx,
        dojoId,
        actorId,
        'CycleSession',
        id,
        'CYCLE_SESSION_REVIEWED',
      );
      return { ok: true };
    });
  }
  async archiveCycle(dojoId: string, actorId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.staff(tx, dojoId, actorId);
      const row = await tx.trainingCycle.findFirst({ where: { id, dojoId } });
      if (!row) throw new NotFoundException('Ciclo no encontrado');
      await tx.trainingCycle.update({
        where: { id },
        data: { archivedAt: new Date() },
      });
      await this.audit(
        tx,
        dojoId,
        actorId,
        'TrainingCycle',
        id,
        'CYCLE_ARCHIVED',
      );
      return { ok: true };
    });
  }
  async inventory(dojoId: string, actorId: string, focus?: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const rows = await this.prisma.stockItem.findMany({
      where: { dojoId, ...(focus ? { id: focus } : {}) },
      orderBy: { name: 'asc' },
      take: 250,
    });
    const sums = await this.prisma.stockLoan.groupBy({
      by: ['itemId'],
      where: { item: { dojoId } },
      _sum: { quantity: true, returned: true },
    });
    return rows.map((r) => {
      const sum = sums.find((s) => s.itemId === r.id),
        outstanding = (sum?._sum.quantity ?? 0) - (sum?._sum.returned ?? 0);
      return { ...r, outstanding, available: r.quantity - outstanding };
    });
  }
  async itemDetail(dojoId: string, actorId: string, id: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    if (!(await this.prisma.stockItem.findFirst({ where: { id, dojoId } })))
      throw new NotFoundException('Artículo no encontrado');
    const loans = await this.prisma.stockLoan.findMany({
      where: {
        itemId: id,
        returned: { lt: this.prisma.stockLoan.fields.quantity },
      },
      orderBy: { dueDate: 'asc' },
      take: 200,
    });
    const names = await this.prisma.user.findMany({
      where: { id: { in: loans.map((l) => l.studentId) } },
      select: { id: true, name: true },
    });
    const movements = await this.prisma.stockMovement.findMany({
      where: { itemId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return {
      loans: loans.map((l) => ({
        ...l,
        studentName:
          names.find((n) => n.id === l.studentId)?.name ??
          'Alumno desvinculado',
        overdue: l.dueDate.toISOString().slice(0, 10) < nowInChile().date,
      })),
      movements,
    };
  }
  async saveStock(dojoId: string, actorId: string, dto: StockDto, id?: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.staff(tx, dojoId, actorId);
      const data = {
        name: this.text(dto.name),
        category: this.text(dto.category),
        quantity: dto.quantity,
        note: dto.note.trim(),
        ...(dto.minimumAvailable !== undefined
          ? { minimumAvailable: dto.minimumAvailable }
          : {}),
        ...(dto.maintenanceDate !== undefined
          ? {
              maintenanceDate: dto.maintenanceDate
                ? this.date(dto.maintenanceDate)
                : null,
            }
          : {}),
      };
      if (id) {
        await tx.$queryRaw`SELECT "id" FROM "StockItem" WHERE "id"=${id} AND "dojoId"=${dojoId} FOR UPDATE`;
        const item = await tx.stockItem.findFirst({
          where: { id, dojoId, archivedAt: null },
        });
        if (!item) throw new NotFoundException('Artículo no disponible');
        if (item.updatedAt.toISOString() !== dto.expectedUpdatedAt)
          throw new ConflictException(
            'El artículo cambió. Actualiza el inventario.',
          );
        const sums = await tx.stockLoan.aggregate({
          where: { itemId: id },
          _sum: { quantity: true, returned: true },
        });
        if (
          data.quantity <
          (sums._sum.quantity ?? 0) - (sums._sum.returned ?? 0)
        )
          throw new ConflictException(
            'La cantidad total no puede ser menor que lo prestado',
          );
        await tx.stockItem.update({ where: { id }, data });
        await tx.stockMovement.create({
          data: {
            itemId: id,
            actorId,
            kind: 'ADJUST',
            quantity: data.quantity - item.quantity,
            note: data.note || 'Actualización del artículo',
          },
        });
      } else {
        const row = await tx.stockItem.create({ data: { dojoId, ...data } });
        id = row.id;
        await tx.stockMovement.create({
          data: {
            itemId: id,
            actorId,
            kind: 'INITIAL',
            quantity: data.quantity,
            note: data.note || 'Registro inicial',
          },
        });
      }
      await this.audit(tx, dojoId, actorId, 'StockItem', id, 'STOCK_SAVED');
      return { id };
    });
  }
  async loan(dojoId: string, actorId: string, id: string, dto: LoanDto) {
    const dueDate = this.date(dto.dueDate, true);
    return this.prisma.$transaction(async (tx) => {
      await this.staff(tx, dojoId, actorId);
      await tx.$queryRaw`SELECT "id" FROM "StockItem" WHERE "id"=${id} AND "dojoId"=${dojoId} FOR UPDATE`;
      const item = await tx.stockItem.findFirst({
        where: { id, dojoId, archivedAt: null },
      });
      if (!item) throw new NotFoundException('Artículo no disponible');
      if (
        !(await tx.dojoMembership.findFirst({
          where: { dojoId, userId: dto.studentId, role: 'STUDENT' },
        }))
      )
        throw new BadRequestException('Elige un alumno actual de esta escuela');
      const sums = await tx.stockLoan.aggregate({
        where: { itemId: id },
        _sum: { quantity: true, returned: true },
      });
      if (
        item.quantity - (sums._sum.quantity ?? 0) + (sums._sum.returned ?? 0) <
        dto.quantity
      )
        throw new ConflictException('No hay suficientes unidades disponibles');
      const row = await tx.stockLoan.create({
        data: {
          itemId: id,
          studentId: dto.studentId,
          quantity: dto.quantity,
          dueDate,
          createdById: actorId,
        },
      });
      await tx.stockMovement.create({
        data: {
          itemId: id,
          loanId: row.id,
          actorId,
          kind: 'LOAN',
          quantity: dto.quantity,
          note: this.text(dto.note, 3),
        },
      });
      await this.audit(
        tx,
        dojoId,
        actorId,
        'StockLoan',
        row.id,
        'STOCK_LOANED',
      );
      return { id: row.id };
    });
  }
  async returnLoan(
    dojoId: string,
    actorId: string,
    id: string,
    dto: ReturnDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.staff(tx, dojoId, actorId);
      const ref = await tx.stockLoan.findFirst({
        where: { id, item: { dojoId } },
      });
      if (!ref) throw new NotFoundException('Préstamo no encontrado');
      await tx.$queryRaw`SELECT "id" FROM "StockItem" WHERE "id"=${ref.itemId} AND "dojoId"=${dojoId} FOR UPDATE`;
      const loan = await tx.stockLoan.findUniqueOrThrow({ where: { id } });
      if (String(loan.returned) !== dto.expectedReturned)
        throw new ConflictException(
          'Ya se registró otra devolución. Actualiza.',
        );
      if (dto.quantity > loan.quantity - loan.returned)
        throw new BadRequestException(
          'La devolución supera las unidades pendientes',
        );
      await tx.stockLoan.update({
        where: { id },
        data: { returned: { increment: dto.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          itemId: loan.itemId,
          loanId: id,
          actorId,
          kind: 'RETURN',
          quantity: dto.quantity,
          note: this.text(dto.note, 3),
        },
      });
      await this.audit(tx, dojoId, actorId, 'StockLoan', id, 'STOCK_RETURNED');
      return { ok: true };
    });
  }
  async archiveStock(dojoId: string, actorId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.staff(tx, dojoId, actorId);
      const item = await tx.stockItem.findFirst({ where: { id, dojoId } });
      if (!item) throw new NotFoundException('Artículo no encontrado');
      const s = await tx.stockLoan.aggregate({
        where: { itemId: id },
        _sum: { quantity: true, returned: true },
      });
      if ((s._sum.quantity ?? 0) > (s._sum.returned ?? 0))
        throw new ConflictException(
          'Recibe primero todas las unidades prestadas',
        );
      await tx.stockItem.update({
        where: { id },
        data: { archivedAt: new Date() },
      });
      await this.audit(tx, dojoId, actorId, 'StockItem', id, 'STOCK_ARCHIVED');
      return { ok: true };
    });
  }
  async budgets(dojoId: string, actorId: string, month: string) {
    const m = await this.authz.assertInstructorInDojo(actorId, dojoId);
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))
      throw new BadRequestException('Elige un mes válido');
    const { from, to } = monthRange(month);
    const [lines, entries] = await Promise.all([
      this.prisma.budgetLine.findMany({ where: { dojoId, month } }),
      this.prisma.ledgerEntry.findMany({
        where: {
          dojoId,
          occurredOn: { gte: from, lte: to },
          status: { not: 'CANCELLED' },
        },
        select: { kind: true, category: true, status: true, amountCents: true },
      }),
    ]);
    return {
      month,
      canEdit: m.role === 'PROFESSOR',
      items: [
        ...INCOME_CATEGORIES.map((c) => ({ kind: 'INCOME' as const, ...c })),
        ...EXPENSE_CATEGORIES.map((c) => ({ kind: 'EXPENSE' as const, ...c })),
      ].map((c) => {
        const plan = lines.find(
            (l) => l.kind === c.kind && l.category === c.id,
          ),
          filtered = entries.filter(
            (e) => e.kind === c.kind && e.category === c.id,
          ),
          actual = filtered
            .filter((e) => e.status === 'PAID')
            .reduce((a, e) => a + e.amountCents, 0),
          pending = filtered
            .filter((e) => e.status === 'PENDING')
            .reduce((a, e) => a + e.amountCents, 0);
        return {
          kind: c.kind,
          category: c.id,
          label: c.label,
          planned: plan?.plannedCents ?? null,
          actual,
          pending,
          variance: plan
            ? c.kind === 'EXPENSE'
              ? plan.plannedCents - actual
              : actual - plan.plannedCents
            : null,
          note: plan?.note ?? '',
          updatedAt: plan?.updatedAt ?? null,
        };
      }),
    };
  }
  async saveBudget(dojoId: string, actorId: string, dto: BudgetDto) {
    if (!isLedgerCategory(dto.kind, dto.category))
      throw new BadRequestException('Categoría inválida');
    return this.prisma.$transaction(async (tx) => {
      await this.staff(tx, dojoId, actorId, true);
      const where = {
        dojoId_month_kind_category: {
          dojoId,
          month: dto.month,
          kind: dto.kind,
          category: dto.category,
        },
      };
      const old = await tx.budgetLine.findUnique({ where });
      if ((old?.updatedAt.toISOString() ?? undefined) !== dto.expectedUpdatedAt)
        throw new ConflictException(
          'El presupuesto cambió. Actualiza antes de guardar.',
        );
      const row = await tx.budgetLine.upsert({
        where,
        create: {
          dojoId,
          month: dto.month,
          kind: dto.kind,
          category: dto.category,
          plannedCents: dto.plannedCents,
          note: dto.note.trim(),
        },
        update: { plannedCents: dto.plannedCents, note: dto.note.trim() },
      });
      await this.audit(
        tx,
        dojoId,
        actorId,
        'BudgetLine',
        row.id,
        'BUDGET_UPDATED',
      );
      return { ok: true };
    });
  }
}
