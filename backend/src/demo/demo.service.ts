import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { addDays } from 'date-fns';
import { AuthService } from '../auth/auth.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEMO_DOJO_SLUG,
  DEMO_DOMAIN,
  demoEmail,
  type DemoRole,
} from './demo.catalog';
import { seedDemoSchool } from './demo.seed';

const RESET_EVERY_MS = 24 * 60 * 60 * 1000;
const FIRST_RESET_DELAY_MS = 60 * 1000;
/** Refresh tokens last 30 days; demo sessions older than two days are dropped on reset. */
const KEEP_SESSIONS_DAYS = 28;

export type DemoLeadInput = {
  name: string;
  email: string;
  dojoName?: string;
  contactOk: boolean;
};

@Injectable()
export class DemoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DemoService.name);
  private timers: NodeJS.Timeout[] = [];
  private running: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  get enabled() {
    return process.env.DEMO_ENABLED !== 'false';
  }

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || !this.enabled) return;
    const resetQuietly = () => void this.reset().catch(() => undefined);
    const first = setTimeout(resetQuietly, FIRST_RESET_DELAY_MS);
    const every = setInterval(resetQuietly, RESET_EVERY_MS);
    first.unref();
    every.unref();
    this.timers.push(first, every);
  }

  onModuleDestroy() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  /** One reset at a time; callers share the one in flight. */
  reset(): Promise<void> {
    this.running ??= this.rebuild().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async rebuild() {
    try {
      await seedDemoSchool(this.prisma);
      await this.prisma.refreshToken.deleteMany({
        where: {
          user: { email: { endsWith: `@${DEMO_DOMAIN}` } },
          expiresAt: { lt: addDays(new Date(), KEEP_SESSIONS_DAYS) },
        },
      });
    } catch (err) {
      this.logger.error(
        `No se pudo armar la escuela de ejemplo: ${(err as Error).message}`,
      );
      throw err;
    }
  }

  async session(role: DemoRole, lead: DemoLeadInput) {
    if (!this.enabled) throw new NotFoundException();
    let user = await this.findLogin(role);
    if (!user) {
      await this.reset().catch(() => undefined);
      user = await this.findLogin(role);
    }
    if (!user)
      throw new ServiceUnavailableException(
        'La escuela de ejemplo no está disponible ahora.',
      );
    await this.recordLead(role, lead);
    return this.auth.issueTokensForUser(user.id);
  }

  listLeads() {
    return this.prisma.demoLead.findMany({
      orderBy: { lastVisitAt: 'desc' },
      take: 200,
    });
  }

  private recordLead(role: DemoRole, lead: DemoLeadInput) {
    const data = {
      name: lead.name.trim(),
      dojoName: lead.dojoName?.trim() || null,
      contactOk: lead.contactOk,
      lastRole: role,
    };
    const email = lead.email.trim().toLowerCase();
    return this.prisma.demoLead.upsert({
      where: { email },
      create: { email, ...data },
      update: { ...data, visits: { increment: 1 }, lastVisitAt: new Date() },
    });
  }

  private async findLogin(role: DemoRole) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { slug: DEMO_DOJO_SLUG },
      select: { id: true },
    });
    if (!dojo) return null;
    return this.prisma.user.findUnique({
      where: { email: demoEmail(role) },
      select: { id: true },
    });
  }
}
