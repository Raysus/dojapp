import { Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { adminAlertEmail } from '../mail/mail.templates';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  IGNORED_CLIENT,
  cleanPath,
  fingerprint,
  scrub,
} from './error-log.util';

export type ErrorReport = {
  source: 'web' | 'api';
  message: string;
  stack?: string | null;
  path?: string | null;
  release?: string | null;
  userAgent?: string | null;
};

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
const RETENTION_MS = 90 * DAY_MS;
const ALERTS_PER_HOUR = 5;
const NEW_WEB_ERRORS_PER_HOUR = 100;

function readRelease(): string | null {
  try {
    return (
      readFileSync(join(process.cwd(), 'RELEASE'), 'utf8')
        .trim()
        .slice(0, 60) || null
    );
  } catch {
    return null;
  }
}

@Injectable()
export class ErrorLogService {
  private readonly logger = new Logger(ErrorLogService.name);
  readonly release = readRelease();
  private alerts: number[] = [];
  private newWebErrors: number[] = [];
  private lastPrune = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  /** Never throws: a failure to log must not break the request that failed. */
  async record(report: ErrorReport): Promise<void> {
    try {
      await this.save(report);
      await this.prune();
    } catch (error) {
      this.logger.warn(`Could not record error: ${(error as Error).message}`);
    }
  }

  recordApi(
    exception: unknown,
    method: string | undefined,
    route: string | undefined,
  ) {
    const error =
      exception instanceof Error ? exception : new Error(String(exception));
    return this.record({
      source: 'api',
      message: `${method ?? '?'} ${cleanPath(route) ?? '?'}: ${error.name}: ${error.message}`,
      stack: error.stack,
      path: route,
      release: this.release,
    });
  }

  list(includeResolved: boolean) {
    return this.prisma.appError.findMany({
      where: includeResolved ? {} : { resolvedAt: null },
      orderBy: { lastSeenAt: 'desc' },
      take: 100,
    });
  }

  async resolve(id: string) {
    await this.prisma.appError.updateMany({
      where: { id },
      data: { resolvedAt: new Date() },
    });
    return { ok: true };
  }

  private async save(report: ErrorReport) {
    if (report.source === 'web' && IGNORED_CLIENT.test(report.message)) return;
    const message = scrub(report.message, 1000);
    const stack = report.stack ? scrub(report.stack, 4000) : null;
    const data = {
      message,
      stack,
      path: cleanPath(report.path),
      release: report.release ? scrub(report.release, 60) : null,
      userAgent: report.userAgent ? report.userAgent.slice(0, 200) : null,
    };
    const key = fingerprint(report.source, message, stack);
    const now = new Date();

    const existing = await this.prisma.appError.findUnique({
      where: { fingerprint: key },
      select: { id: true, resolvedAt: true },
    });
    if (existing) {
      await this.prisma.appError.update({
        where: { id: existing.id },
        data: {
          ...data,
          count: { increment: 1 },
          lastSeenAt: now,
          resolvedAt: null,
        },
      });
      if (existing.resolvedAt)
        this.alert('volvió a aparecer', report.source, data);
      return;
    }

    if (
      report.source === 'web' &&
      !this.take(this.newWebErrors, NEW_WEB_ERRORS_PER_HOUR)
    )
      return;
    try {
      await this.prisma.appError.create({
        data: { ...data, fingerprint: key, source: report.source },
      });
    } catch (error) {
      if ((error as { code?: string }).code !== 'P2002') throw error;
      await this.prisma.appError.update({
        where: { fingerprint: key },
        data: { count: { increment: 1 }, lastSeenAt: now },
      });
      return;
    }
    this.alert('nuevo', report.source, data);
  }

  private alert(
    kind: string,
    source: string,
    data: {
      message: string;
      stack: string | null;
      path: string | null;
      release: string | null;
    },
  ) {
    if (!this.take(this.alerts, ALERTS_PER_HOUR)) return;
    const lines = [
      `Error ${kind} en ${source === 'api' ? 'la API' : 'la app'}.`,
      data.message,
      `Ruta: ${data.path ?? '—'} · Versión: ${data.release ?? '—'}`,
      ...(data.stack ? data.stack.split('\n').slice(0, 6) : []),
      'Revísalo en Administración → Errores.',
    ];
    void this.mail.send(
      adminAlertEmail({
        subject: `Error ${kind}: ${data.message.slice(0, 80)}`,
        lines,
      }),
    );
  }

  /** Sliding one-hour window; returns false once the limit is reached. */
  private take(window: number[], limit: number): boolean {
    const now = Date.now();
    while (window.length && window[0] < now - HOUR_MS) window.shift();
    if (window.length >= limit) return false;
    window.push(now);
    return true;
  }

  private async prune() {
    if (Date.now() - this.lastPrune < DAY_MS) return;
    this.lastPrune = Date.now();
    await this.prisma.appError.deleteMany({
      where: { lastSeenAt: { lt: new Date(Date.now() - RETENTION_MS) } },
    });
  }
}
