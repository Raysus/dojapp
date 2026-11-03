import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function auditReference(req: Request & { user?: { sub?: string } }) {
  const actorId = req.user?.sub;
  // Only route templates supplied by Express; never raw URLs, queries, headers or bodies.
  const path = (req.route as { path?: unknown } | undefined)?.path;
  if (!actorId || !UUID.test(actorId) || typeof path !== 'string') return null;
  const route = path.slice(0, 240),
    raw = req.params?.dojoId,
    dojoId = typeof raw === 'string' && UUID.test(raw) ? raw : null;
  return { actorId, method: req.method.slice(0, 12), route, dojoId };
}
@Injectable()
export class RequestAuditService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger(RequestAuditService.name);
  private timer?: NodeJS.Timeout;
  constructor(private prisma: PrismaService) {}
  onModuleInit() {
    if (process.env.JEST_WORKER_ID) return;
    this.timer = setInterval(
      () => void this.prune().catch(() => this.failed()),
      86400000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  failed() {
    this.logger.error(
      'No se pudo completar un registro de auditoría HTTP; revisar registros pendientes.',
    );
  }
  async begin(ref: NonNullable<ReturnType<typeof auditReference>>) {
    return this.prisma.requestAudit.create({ data: ref, select: { id: true } });
  }
  async finish(id: string, status: number) {
    await this.prisma.requestAudit.update({
      where: { id },
      data: {
        status,
        completedAt: new Date(),
        outcome:
          status === 0
            ? 'UNKNOWN'
            : status >= 200 && status < 400
              ? 'SUCCESS'
              : status === 403
                ? 'DENIED'
                : 'FAILED',
      },
    });
  }
  async denied(
    ref: NonNullable<ReturnType<typeof auditReference>>,
    record = true,
  ) {
    const windowStart = new Date(Math.floor(Date.now() / 600000) * 600000);
    const key = createHash('sha256')
      .update(
        [ref.actorId, ref.route, ref.dojoId, windowStart.toISOString()].join(
          '|',
        ),
      )
      .digest('hex');
    await this.prisma.$transaction(async (tx) => {
      if (record)
        await tx.requestAudit.create({
          data: {
            ...ref,
            status: 403,
            outcome: 'DENIED',
            completedAt: new Date(),
          },
        });
      const bucket = await tx.accessDenialBucket.upsert({
        where: { key },
        create: {
          key,
          actorId: ref.actorId,
          route: ref.route,
          dojoId: ref.dojoId,
          windowStart,
        },
        update: { count: { increment: 1 } },
      });
      if (bucket.count >= 5) {
        await tx.accessSecurityAlert.upsert({
          where: { bucketKey: key },
          create: {
            bucketKey: key,
            actorId: ref.actorId,
            route: ref.route,
            dojoId: ref.dojoId,
            count: bucket.count,
          },
          update: {},
        });
        await tx.accessSecurityAlert.updateMany({
          where: { bucketKey: key, count: { lt: bucket.count } },
          data: { count: bucket.count },
        });
      }
    });
  }
  alerts() {
    return this.prisma.accessSecurityAlert.findMany({
      orderBy: [{ state: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
  }
  async acknowledge(id: string, actorId: string) {
    const row = await this.prisma.accessSecurityAlert.findUnique({
      where: { id },
    });
    if (!row) throw new NotFoundException();
    return this.prisma.accessSecurityAlert.update({
      where: { id },
      data: {
        state: 'ACKNOWLEDGED',
        acknowledgedAt: row.acknowledgedAt || new Date(),
        acknowledgedById: row.acknowledgedById || actorId,
      },
    });
  }
  private async prune() {
    const before = new Date(Date.now() - 730 * 86400000);
    await this.prisma.requestAudit.deleteMany({
      where: { createdAt: { lt: before } },
    });
    await this.prisma.accessDenialBucket.deleteMany({
      where: { windowStart: { lt: new Date(Date.now() - 86400000) } },
    });
    await this.prisma.accessSecurityAlert.deleteMany({
      where: { state: 'ACKNOWLEDGED', createdAt: { lt: before } },
    });
  }
}
