import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, SchoolReportCadence } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile, startOfChileDay } from '../schedule/schedule.util';
import {
  schoolLock,
  staffAccess,
} from '../school-management/continuity-access';

function addDays(date: Date, days: number) {
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() + days,
    ),
  );
}

function periodStart(cadence: SchoolReportCadence, date: Date) {
  if (cadence === 'WEEKLY') return addDays(date, -((date.getUTCDay() + 6) % 7));
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function nextPeriod(cadence: SchoolReportCadence, date: Date) {
  if (cadence === 'WEEKLY') return addDays(date, 7);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
}

const dateKey = (date: Date) => date.toISOString().slice(0, 10);

@Injectable()
export class ScheduledSchoolReportsService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(ScheduledSchoolReportsService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.JEST_WORKER_ID) return;
    const run = () =>
      void this.generateDue().catch(() =>
        this.logger.error('Falló la generación de informes de escuela.'),
      );
    this.timer = setInterval(run, 5 * 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  list(dojoId: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await staffAccess(tx, dojoId, actor, true);
      const [schedules, reports] = await Promise.all([
        tx.schoolReportSchedule.findMany({
          where: { dojoId },
          select: { cadence: true, nextDueOn: true },
        }),
        tx.schoolScheduledReport.findMany({
          where: { dojoId },
          omit: { dojoId: true },
          orderBy: [{ from: 'desc' }, { cadence: 'asc' }],
          take: 60,
        }),
      ]);
      return {
        schedules: schedules.map((row) => ({
          ...row,
          nextDueOn: dateKey(row.nextDueOn),
        })),
        reports: reports.map((row) => ({
          ...row,
          from: dateKey(row.from),
          until: dateKey(row.until),
        })),
      };
    });
  }

  toggle(
    dojoId: string,
    actor: string,
    cadence: SchoolReportCadence,
    enabled: boolean,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actor, true);
      if (enabled) {
        const nextFrom = periodStart(cadence, new Date(nowInChile().date));
        await tx.schoolReportSchedule.upsert({
          where: { dojoId_cadence: { dojoId, cadence } },
          update: {},
          create: {
            dojoId,
            cadence,
            nextFrom,
            nextDueOn: nextPeriod(cadence, nextFrom),
          },
        });
      } else {
        await tx.schoolReportSchedule.deleteMany({
          where: { dojoId, cadence },
        });
      }
      return { enabled };
    });
  }

  async generateDue(today = new Date(nowInChile().date)) {
    if (this.running) return;
    this.running = true;
    try {
      const due = await this.prisma.schoolReportSchedule.findMany({
        where: { nextDueOn: { lte: today } },
        select: { dojoId: true, cadence: true },
        orderBy: [{ nextDueOn: 'asc' }, { dojoId: 'asc' }, { cadence: 'asc' }],
        take: 200,
      });
      for (const { dojoId, cadence } of due) {
        try {
          await this.prisma.$transaction(async (tx) => {
            const [schedule] = await tx.$queryRaw<
              Array<{ nextFrom: Date; nextDueOn: Date }>
            >`
              SELECT "nextFrom", "nextDueOn" FROM "SchoolReportSchedule"
              WHERE "dojoId"=${dojoId} AND "cadence"=${cadence}::"SchoolReportCadence" AND "nextDueOn"<=${today}::date
              FOR UPDATE SKIP LOCKED`;
            if (!schedule) return;
            const from = schedule.nextFrom;
            const nextFrom = schedule.nextDueOn;
            const data = await this.summarize(tx, dojoId, from, nextFrom);
            await tx.schoolScheduledReport.upsert({
              where: { dojoId_cadence_from: { dojoId, cadence, from } },
              create: {
                dojoId,
                cadence,
                from,
                until: addDays(nextFrom, -1),
                ...data,
              },
              update: {},
            });
            await tx.schoolReportSchedule.update({
              where: { dojoId_cadence: { dojoId, cadence } },
              data: { nextFrom, nextDueOn: nextPeriod(cadence, nextFrom) },
            });
          });
        } catch {
          this.logger.error(
            'No se pudo guardar un informe de escuela; se reintentará.',
          );
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async summarize(
    tx: Prisma.TransactionClient,
    dojoId: string,
    from: Date,
    nextFrom: Date,
  ) {
    const date = { gte: from, lt: nextFrom };
    const timestamps = {
      gte: startOfChileDay(from),
      lt: startOfChileDay(nextFrom),
    };
    const [present, absent, closedClasses, applications, enrollments] =
      await Promise.all([
        tx.attendance.count({
          where: { dojoId, date, OR: [{ present: true }, { late: true }] },
        }),
        tx.attendance.count({
          where: { dojoId, date, present: false, late: false },
        }),
        tx.classClosure.count({ where: { dojoId, date } }),
        tx.enrollmentRequest.count({
          where: { dojoId, verifiedAt: timestamps },
        }),
        tx.enrollmentRequest.count({
          where: { dojoId, status: 'APPROVED', reviewedAt: timestamps },
        }),
      ]);
    return { present, absent, closedClasses, applications, enrollments };
  }
}
