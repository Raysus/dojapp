import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import { promoteMakeups } from './makeup-capacity';

@Injectable()
export class MakeupPromotionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MakeupPromotionService.name);
  private timers: NodeJS.Timeout[] = [];
  private running = false;
  constructor(private readonly prisma: PrismaService) {}
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timers = [
      setTimeout(() => void this.sweep(), 30000),
      setInterval(() => void this.sweep(), 60000),
    ];
    for (const timer of this.timers) timer.unref();
  }
  onModuleDestroy() {
    for (const timer of this.timers) clearTimeout(timer);
  }
  async sweep() {
    if (this.running) return;
    this.running = true;
    try {
      const sessions = await this.prisma.absenceNotice.findMany({
        where: {
          status: 'JUSTIFIED',
          makeupStatus: 'WAITLISTED',
          makeupSlotId: { not: null },
          makeupDate: { gte: new Date(nowInChile().date) },
        },
        distinct: ['dojoId', 'makeupSlotId', 'makeupDate'],
        select: { dojoId: true, makeupSlotId: true, makeupDate: true },
        orderBy: { makeupDate: 'asc' },
      });
      for (const session of sessions) {
        const { dojoId, makeupSlotId, makeupDate } = session;
        if (!makeupSlotId || !makeupDate) continue;
        await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR SHARE`;
          const locked = await tx.$queryRaw<
            Array<{ id: string }>
          >`SELECT "id" FROM "ClassSlot" WHERE "id" = ${makeupSlotId} AND "dojoId" = ${dojoId} FOR UPDATE SKIP LOCKED`;
          if (locked.length)
            await promoteMakeups(tx, dojoId, makeupSlotId, makeupDate, null);
        });
      }
    } catch (error) {
      this.logger.warn(
        `No se pudo revisar la lista de recuperaciones: ${(error as Error).message}`,
      );
    } finally {
      this.running = false;
    }
  }
}
