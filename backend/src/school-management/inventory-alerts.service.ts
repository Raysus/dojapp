import {
  ForbiddenException,
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { PushService } from '../push/push.service';
import { nowInChile } from '../schedule/schedule.util';
import { isDemoEmail } from '../demo/demo.catalog';
@Injectable()
export class InventoryAlertsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly push: PushService,
  ) {}
  onModuleInit() {
    if (process.env.JEST_WORKER_ID) return;
    this.timer = setInterval(() => void this.work().catch(() => {}), 300000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async calculate(dojoId: string) {
    const today = new Date(nowInChile().date),
      soon = new Date(today.getTime() + 7 * 86400000);
    const [items, sums, late] = await Promise.all([
      this.prisma.stockItem.findMany({
        where: { dojoId, archivedAt: null },
        orderBy: { name: 'asc' },
      }),
      this.prisma.stockLoan.groupBy({
        by: ['itemId'],
        where: { item: { dojoId, archivedAt: null } },
        _sum: { quantity: true, returned: true },
      }),
      this.prisma.stockLoan.groupBy({
        by: ['itemId'],
        where: {
          item: { dojoId, archivedAt: null },
          dueDate: { lt: today },
          returned: { lt: this.prisma.stockLoan.fields.quantity },
        },
        _sum: { quantity: true, returned: true },
        _count: { _all: true },
      }),
    ]);
    const alerts = items.flatMap((item) => {
      const sum = sums.find((s) => s.itemId === item.id),
        available =
          item.quantity - (sum?._sum.quantity ?? 0) + (sum?._sum.returned ?? 0),
        overdue = late.find((l) => l.itemId === item.id);
      const rows: Array<{
        itemId: string;
        name: string;
        kind: string;
        message: string;
      }> = [];
      if (item.minimumAvailable > 0 && available < item.minimumAvailable)
        rows.push({
          itemId: item.id,
          name: item.name,
          kind: 'LOW_STOCK',
          message: `${available} disponibles; mínimo: ${item.minimumAvailable}`,
        });
      if (overdue)
        rows.push({
          itemId: item.id,
          name: item.name,
          kind: 'OVERDUE',
          message: `${overdue._count._all} préstamos atrasados; ${(overdue._sum.quantity ?? 0) - (overdue._sum.returned ?? 0)} unidades pendientes`,
        });
      if (item.maintenanceDate && item.maintenanceDate <= soon)
        rows.push({
          itemId: item.id,
          name: item.name,
          kind: 'MAINTENANCE',
          message: `Mantenimiento ${item.maintenanceDate < today ? 'atrasado' : 'próximo'}: ${item.maintenanceDate.toISOString().slice(0, 10).split('-').reverse().join('/')}`,
        });
      return rows;
    });
    return {
      total: alerts.length,
      items: alerts.slice(0, 100),
      date: nowInChile().date,
    };
  }
  async list(dojoId: string, userId: string) {
    await this.authz.assertInstructorInDojo(userId, dojoId);
    const [data, p] = await Promise.all([
      this.calculate(dojoId),
      this.prisma.stockAlertPreference.findUnique({
        where: { dojoId_userId: { dojoId, userId } },
      }),
    ]);
    return { ...data, enabled: p?.enabled ?? false };
  }
  async preference(dojoId: string, userId: string, enabled: boolean) {
    await this.authz.assertInstructorInDojo(userId, dojoId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${userId} FOR SHARE`;
      const m = await tx.dojoMembership.findUnique({
        where: { userId_dojoId: { dojoId, userId } },
      });
      if (!m || !['PROFESSOR', 'INSTRUCTOR'].includes(m.role))
        throw new ForbiddenException();
      await tx.stockAlertPreference.upsert({
        where: { dojoId_userId: { dojoId, userId } },
        create: { dojoId, userId, enabled },
        update: { enabled },
      });
      return { ok: true };
    });
  }
  private async work() {
    const clock = nowInChile();
    if (this.running || clock.time < '09:00' || clock.time >= '10:00') return;
    this.running = true;
    try {
      const prefs = await this.prisma.stockAlertPreference.findMany({
          where: { enabled: true },
        }),
        counts = new Map<string, number>();
      for (const p of prefs) {
        if (!counts.has(p.dojoId))
          counts.set(p.dojoId, (await this.calculate(p.dojoId)).total);
        if (!counts.get(p.dojoId)) continue;
        const [m, u, fresh] = await Promise.all([
          this.prisma.dojoMembership.findUnique({
            where: { userId_dojoId: { dojoId: p.dojoId, userId: p.userId } },
          }),
          this.prisma.user.findUnique({
            where: { id: p.userId },
            select: { email: true },
          }),
          this.prisma.stockAlertPreference.findUnique({
            where: { dojoId_userId: { dojoId: p.dojoId, userId: p.userId } },
          }),
        ]);
        if (
          !m ||
          !['PROFESSOR', 'INSTRUCTOR'].includes(m.role) ||
          !u ||
          isDemoEmail(u.email) ||
          !fresh?.enabled
        )
          continue;
        try {
          await this.push.notifyInventory(
            p.userId,
            `inventory:${p.dojoId}:${p.userId}:${clock.date}`,
            p.dojoId,
          );
        } catch {
          /* A failed recipient is retried next tick without blocking others. */
        }
      }
    } finally {
      this.running = false;
    }
  }
}
