import { Injectable, Logger } from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service';
import { scrub } from '../error-log/error-log.util';
import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 24 * 60 * 60_000;
const RETENTION_MS = 730 * DAY_MS;

export type AuditInput = {
  dojoId: string;
  actorId: string;
  action: string;
  entity: string;
  entityId?: string | null;
  summary: string;
};

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);
  private lastPrune = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  /** Never throws: a failed audit write must not undo the action it describes. */
  record(input: AuditInput) {
    void this.save(input);
  }

  async list(dojoId: string, actorId: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    return this.prisma.auditEvent.findMany({
      where: { dojoId },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        summary: true,
        createdAt: true,
        actor: { select: { id: true, name: true } },
      },
    });
  }

  private async save(input: AuditInput) {
    try {
      await this.prisma.auditEvent.create({
        data: {
          dojoId: input.dojoId,
          actorId: input.actorId,
          action: input.action.slice(0, 40),
          entity: input.entity.slice(0, 40),
          entityId: input.entityId?.slice(0, 80) ?? null,
          summary: scrub(input.summary, 400),
        },
      });
      await this.prune();
    } catch (error) {
      this.logger.warn(
        `Could not record audit event: ${(error as Error).message}`,
      );
    }
  }

  private async prune() {
    if (Date.now() - this.lastPrune < DAY_MS) return;
    this.lastPrune = Date.now();
    await this.prisma.auditEvent.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - RETENTION_MS) } },
    });
  }
}
