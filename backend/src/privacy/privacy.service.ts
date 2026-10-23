import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePrivacyRequestDto } from './dto/create-privacy-request.dto';

/** Default retention windows (months) — align with LEGAL in frontend. */
const LEAD_MONTHS = 24;
const DEMO_LEAD_MONTHS = 12;
const ARCO_RESOLVED_MONTHS = 24;
const DEFAULT_RETENTION_INTERVAL_HOURS = 24 * 7;
const FIRST_RUN_DELAY_MS = 5 * 60 * 1000;

@Injectable()
export class PrivacyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrivacyService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly prisma: PrismaService) {}

  /** Retention sweep shortly after boot and then every PRIVACY_RETENTION_INTERVAL_HOURS (0 disables). */
  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const hours = Number(
      process.env.PRIVACY_RETENTION_INTERVAL_HOURS ??
        DEFAULT_RETENTION_INTERVAL_HOURS,
    );
    if (!Number.isFinite(hours) || hours <= 0) return;
    const first = setTimeout(
      () => void this.runScheduledPurge(),
      FIRST_RUN_DELAY_MS,
    );
    const every = setInterval(
      () => void this.runScheduledPurge(),
      hours * 60 * 60 * 1000,
    );
    first.unref();
    every.unref();
    this.timers.push(first, every);
  }

  onModuleDestroy() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  private async runScheduledPurge() {
    try {
      const result = await this.purgeRetention();
      this.logger.log(`Retention sweep: ${JSON.stringify(result.deleted)}`);
    } catch (err) {
      this.logger.warn(
        `Retention sweep failed: ${(err as Error)?.message ?? err}`,
      );
    }
  }

  createRequest(dto: CreatePrivacyRequestDto) {
    return this.prisma.privacyRequest.create({
      data: {
        kind: dto.kind,
        name: dto.name.trim(),
        email: dto.email.trim().toLowerCase(),
        detail: dto.detail?.trim() || null,
      },
      select: { id: true, createdAt: true },
    });
  }

  listRequests() {
    return this.prisma.privacyRequest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async resolve(id: string) {
    return this.prisma.privacyRequest.update({
      where: { id },
      data: { status: 'RESOLVED', resolvedAt: new Date() },
    });
  }

  /**
   * Purge data past retention windows (Ley 21.719 — limitación de conservación).
   * Safe/automated: leads, resolved ARCO, expired refresh tokens.
   * Active accounts and open ARCO requests are never deleted here.
   */
  async purgeRetention(opts?: {
    leadMonths?: number;
    arcoResolvedMonths?: number;
  }) {
    const leadMonths = opts?.leadMonths ?? LEAD_MONTHS;
    const arcoMonths = opts?.arcoResolvedMonths ?? ARCO_RESOLVED_MONTHS;
    const now = Date.now();
    const leadCutoff = new Date(now - leadMonths * 30 * 24 * 60 * 60 * 1000);
    const arcoCutoff = new Date(now - arcoMonths * 30 * 24 * 60 * 60 * 1000);

    const passwordTokenCutoff = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const demoLeadCutoff = new Date(
      now - DEMO_LEAD_MONTHS * 30 * 24 * 60 * 60 * 1000,
    );

    const [leads, demoLeads, arco, tokens, passwordTokens, enrollments] =
      await this.prisma.$transaction([
        this.prisma.billingInquiry.deleteMany({
          where: { createdAt: { lt: leadCutoff } },
        }),
        this.prisma.demoLead.deleteMany({
          where: { lastVisitAt: { lt: demoLeadCutoff } },
        }),
        this.prisma.privacyRequest.deleteMany({
          where: {
            status: 'RESOLVED',
            OR: [
              { resolvedAt: { lt: arcoCutoff } },
              { resolvedAt: null, createdAt: { lt: arcoCutoff } },
            ],
          },
        }),
        this.prisma.refreshToken.deleteMany({
          where: {
            OR: [
              { expiresAt: { lt: new Date() } },
              { revokedAt: { not: null, lt: leadCutoff } },
            ],
          },
        }),
        this.prisma.passwordToken.deleteMany({
          where: {
            OR: [
              { expiresAt: { lt: passwordTokenCutoff } },
              { usedAt: { lt: passwordTokenCutoff } },
            ],
          },
        }),
        this.prisma.enrollmentRequest.deleteMany({
          where: {
            OR: [
              {
                status: 'PENDING_EMAIL',
                createdAt: { lt: new Date(now - 14 * 86400000) },
              },
              { createdAt: { lt: new Date(now - 180 * 86400000) } },
            ],
          },
        }),
      ]);

    return {
      ranAt: new Date().toISOString(),
      cutoffs: {
        leadsBefore: leadCutoff.toISOString(),
        demoLeadsBefore: demoLeadCutoff.toISOString(),
        arcoResolvedBefore: arcoCutoff.toISOString(),
      },
      deleted: {
        billingInquiries: leads.count,
        demoLeads: demoLeads.count,
        privacyRequestsResolved: arco.count,
        refreshTokens: tokens.count,
        passwordTokens: passwordTokens.count,
        enrollments: enrollments.count,
      },
    };
  }
}
