import {
  eligibleOn,
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';
import {
  calendarChanges,
  sessionOverride,
} from '../school-operations/class-calendar';
import { nowInChile } from '../schedule/schedule.util';
import {
  guardianManaged,
  isMinor,
  participationState,
} from '../authorization/student-access';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DojoRole, LedgerKind, LedgerStatus, Prisma } from '@prisma/client';
import webpush from 'web-push';
import { categoryLabel } from '../finance/finance.catalog';
import { dayKey, parseDay } from '../finance/finance.util';
import { todayInChile } from '../events/events.util';
import { PrismaService } from '../prisma/prisma.service';
import { periodLabel } from '../fees/fees.util';
import {
  allowsNotice,
  chileHour,
  classNotice,
  classSlot,
  DUE_LATE_AFTER_DAYS,
  dueNotice,
  dueStage,
  examNotice,
  feeNotice,
  reminderDay,
  shiftDay,
  staffDuesNotice,
  wantsFeeReminder,
  makeupNotice,
  type PushMessage,
} from './push.rules';
import { sendFcm } from './push.fcm';

type DeviceRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
  userId: string;
  kind?: string | null;
};

type PrefRow = {
  consentOn?: boolean;
  reminderDays?: number;
  userId: string;
  classOn: boolean;
  examOn: boolean;
  feeOn: boolean;
};

const TICK_MS = 15 * 60 * 1000;
const FIRST_TICK_MS = 20_000;

/** Browser push services (Chrome/Edge/Opera, Firefox, Safari, Windows). Anything else would make the API call arbitrary URLs. */
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'push.services.mozilla.com',
  'push.apple.com',
  'notify.windows.com',
];

export function isKnownPushService(endpoint: string) {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.port) return false;
    return PUSH_HOSTS.some(
      (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
    );
  } catch {
    return false;
  }
}

@Injectable()
export class PushService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PushService.name);
  private timers: NodeJS.Timeout[] = [];
  private publicKey: string | null = null;
  private ready = false;
  private makeupRunning = false;
  private dueRunning = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.JEST_WORKER_ID) return;
    const purgeOld = () => {
      void this.prisma.pushDiagnostic
        .deleteMany({
          where: { createdAt: { lt: new Date(Date.now() - 30 * 86400000) } },
        })
        .catch(() =>
          this.logger.warn('No se pudo aplicar la retención de diagnósticos'),
        );
    };
    purgeOld();
    const purge = setInterval(purgeOld, 24 * 60 * 60 * 1000);
    purge.unref();
    this.timers.push(purge);
    const first = setTimeout(() => void this.runDueReminders(), FIRST_TICK_MS);
    const every = setInterval(() => void this.runDueReminders(), TICK_MS);
    first.unref();
    every.unref();
    this.timers.push(first, every);
    const makeups = setInterval(
      () => void this.runMakeupNotifications(),
      60_000,
    );
    const reports = setInterval(
      () => void this.runFamilyReportNotifications(),
      60_000,
    );
    reports.unref();
    this.timers.push(reports);
    const firstMakeups = setTimeout(
      () => void this.runMakeupNotifications(),
      10_000,
    );
    makeups.unref();
    firstMakeups.unref();
    this.timers.push(makeups, firstMakeups);
  }

  onModuleDestroy() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  async stateFor(userId: string) {
    const configured = await this.ensureKeys();
    const [pref, devices] = await Promise.all([
      this.prisma.pushPreference.findUnique({ where: { userId } }),
      this.prisma.pushDevice.count({ where: { userId } }),
    ]);
    return {
      configured,
      publicKey: configured ? this.publicKey : null,
      classOn: pref?.classOn ?? true,
      examOn: pref?.examOn ?? true,
      feeOn: pref?.feeOn ?? true,
      consentOn: pref?.consentOn ?? false,
      reminderDays: pref?.reminderDays ?? 1,
      subscribed: devices > 0,
      fcm: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()),
    };
  }

  async savePreferences(
    userId: string,
    input: {
      classOn: boolean;
      examOn: boolean;
      feeOn: boolean;
      consentOn?: boolean;
      reminderDays?: number;
    },
  ) {
    await this.prisma.pushPreference.upsert({
      where: { userId },
      create: { userId, ...input },
      update: input,
    });
    return this.stateFor(userId);
  }

  async subscribe(
    userId: string,
    input: { endpoint: string; p256dh?: string; auth?: string; kind?: string },
  ) {
    if (
      typeof input.endpoint !== 'string' ||
      input.endpoint.length < 10 ||
      input.endpoint.length > 4096
    ) {
      throw new BadRequestException('Falta el identificador del teléfono.');
    }
    const kind = input.kind === 'fcm' ? 'fcm' : 'web';
    if (kind === 'web' && !isKnownPushService(input.endpoint)) {
      throw new BadRequestException(
        'El aviso del navegador necesita una dirección https.',
      );
    }
    await this.ensureKeys();
    const keys = {
      p256dh: input.p256dh || '-',
      auth: input.auth || '-',
    };
    await this.prisma.pushDevice.upsert({
      where: { endpoint: input.endpoint },
      create: { userId, endpoint: input.endpoint, kind, ...keys },
      update: { userId, kind, ...keys },
    });
    return { subscribed: true };
  }

  async clearDevices(userId: string) {
    await this.prisma.pushDevice.deleteMany({ where: { userId } });
    return { subscribed: false };
  }

  async notifyExamCalled(call: {
    id: string;
    userId: string;
    dojoId: string;
    calledAt: Date;
    notes: string | null;
    targetGrade: { name: string } | null;
    theoryRequired?: boolean;
  }) {
    try {
      if (!(await this.ensureKeys())) return;
      const [dojo, links] = await Promise.all([
        this.prisma.dojo.findUnique({
          where: { id: call.dojoId },
          select: { name: true },
        }),
        this.prisma.guardianLink.findMany({
          where: { studentId: call.userId, dojoId: call.dojoId },
          select: { guardianId: true, student: { select: { name: true } } },
        }),
      ]);
      const audience = await this.audience([
        call.userId,
        ...links.map((link) => link.guardianId),
      ]);
      const base = {
        dojoName: dojo?.name ?? 'Tu escuela',
        gradeName: call.targetGrade?.name ?? null,
        notes: call.notes,
      };
      const stamp = `exam:${call.id}:${call.calledAt.toISOString()}`;
      if (allowsNotice(audience.prefs.get(call.userId) ?? null, 'exam')) {
        await this.deliver(
          call.userId,
          stamp,
          {
            ...examNotice(base),
            ...(call.theoryRequired
              ? { url: '/student/progreso?ver=evaluacion' }
              : {}),
          },
          audience.devices.get(call.userId) ?? [],
        );
      }
      for (const link of links) {
        if (link.guardianId === call.userId) continue;
        if (!allowsNotice(audience.prefs.get(link.guardianId) ?? null, 'exam'))
          continue;
        await this.deliver(
          link.guardianId,
          `${stamp}:${link.guardianId}`,
          {
            ...examNotice({ ...base, childName: link.student.name }),
            url: `/familia?hijo=${call.userId}&dojo=${call.dojoId}&ver=${call.theoryRequired ? 'evaluacion' : 'progreso'}`,
          },
          audience.devices.get(link.guardianId) ?? [],
        );
      }
    } catch (err) {
      this.logger.warn(`Exam notice failed: ${(err as Error).message}`);
    }
  }

  /** Publication persists the pending flag; retries never republish the report or expose its contents. */
  async runFamilyReportNotifications() {
    try {
      if (!(await this.ensureKeys())) return;
      const reports = await this.prisma.studentFamilyReport.findMany({
        where: { noticePending: true, publishedAt: { not: null } },
        orderBy: { updatedAt: 'asc' },
        take: 30,
      });
      for (const report of reports) {
        const membership = await this.prisma.dojoMembership.findUnique({
          where: {
            userId_dojoId: { userId: report.studentId, dojoId: report.dojoId },
          },
        });
        if (membership?.role !== DojoRole.STUDENT) continue;
        const links = await this.prisma.guardianLink.findMany({
          where: { studentId: report.studentId, dojoId: report.dojoId },
          select: { guardianId: true },
        });
        const ids = [
          ...new Set([report.studentId, ...links.map((l) => l.guardianId)]),
        ];
        const audience = await this.audience(ids);
        let delivered = true;
        for (const id of ids) {
          // Training notifications use the existing exam/progress preference.
          if (!allowsNotice(audience.prefs.get(id) ?? null, 'exam')) continue;
          const current = await this.prisma.studentFamilyReport.findFirst({
            where: {
              id: report.id,
              publishedAt: { not: null },
              noticePending: true,
              noticeVersion: report.noticeVersion,
            },
          });
          if (!current) break;
          const ok = await this.deliver(
            id,
            `report:${report.id}:${report.noticeVersion}:${id}`,
            {
              title: 'Nuevo informe del profesor',
              body: 'Tienes un informe de progreso disponible. Entra para consultarlo.',
              url:
                id === report.studentId
                  ? '/student/progreso?ver=informes'
                  : `/familia?hijo=${report.studentId}&dojo=${report.dojoId}&ver=informes`,
            },
            audience.devices.get(id) ?? [],
          );
          if (!ok) delivered = false;
        }
        if (delivered)
          await this.prisma.studentFamilyReport.updateMany({
            where: { id: report.id, noticeVersion: report.noticeVersion },
            data: { noticePending: false },
          });
      }
    } catch {
      this.logger.warn('No se pudo completar la cola de avisos de informes');
    }
  }

  async runDueReminders(now = new Date()) {
    if (this.dueRunning) return;
    this.dueRunning = true;
    try {
      if (!(await this.ensureKeys())) return;
      const hour = chileHour(now);
      const slot = classSlot(hour);
      if (slot) {
        await this.remindClasses(reminderDay(now, slot), slot);
        await this.remindWeeklyClasses(reminderDay(now, slot), slot, now);
      }
      if (wantsFeeReminder(hour)) {
        await this.remindFees(todayInChile(now));
        await this.remindConsents(now);
      }
    } catch (err) {
      this.logger.warn(`Reminder tick failed: ${(err as Error).message}`);
    } finally {
      this.dueRunning = false;
    }
  }

  private async recentlyReminded(
    userId: string,
    prefix: string,
    days: number,
    now = new Date(),
  ) {
    if (days <= 1) return false; // Existing day/stage keys already suppress repeated ticks.
    const last = await this.prisma.pushDelivery.findFirst({
      where: {
        userId,
        dedupeKey: { startsWith: prefix },
        createdAt: { gte: new Date(now.getTime() - (days + 1) * 86400000) },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    return (
      !!last &&
      new Date(todayInChile(now)).getTime() -
        new Date(todayInChile(last.createdAt)).getTime() <
        days * 86400000
    );
  }

  private async remindConsents(now: Date) {
    const prefs = await this.prisma.pushPreference.findMany({
      where: { consentOn: true, user: { pushDevices: { some: {} } } },
    });
    const today = todayInChile(now);
    for (const pref of prefs) {
      if (!pref.consentOn) continue;
      const user = await this.prisma.user.findUnique({
        where: { id: pref.userId },
        select: { accessMode: true, birthDate: true },
      });
      if (!user || isMinor(user.birthDate)) continue;
      const [links, memberships] = await Promise.all([
        this.prisma.guardianLink.findMany({
          where: { guardianId: pref.userId },
          select: { studentId: true, dojoId: true },
        }),
        !guardianManaged(user)
          ? this.prisma.dojoMembership.findMany({
              where: { userId: pref.userId, role: DojoRole.STUDENT },
              select: { dojoId: true },
            })
          : Promise.resolve([]),
      ]);
      const pairs = [
        ...new Map(
          [
            ...links,
            ...memberships.map((m) => ({
              studentId: pref.userId,
              dojoId: m.dojoId,
            })),
          ].map((p) => [`${p.studentId}:${p.dojoId}`, p]),
        ).values(),
      ];
      const audience = await this.audience([pref.userId]);
      const pendingGroups = new Map<string, typeof pairs>();
      for (const pair of pairs) {
        const member = await this.prisma.dojoMembership.findUnique({
          where: {
            userId_dojoId: { userId: pair.studentId, dojoId: pair.dojoId },
          },
        });
        if (
          member?.role !== DojoRole.STUDENT ||
          (await participationState(
            this.prisma,
            pair.dojoId,
            pair.studentId,
          )) !== 'PENDING_CONSENTS'
        )
          continue;
        const groupKey = `${pair.dojoId}:${pair.studentId === pref.userId ? 'self' : 'family'}`;
        pendingGroups.set(groupKey, [
          ...(pendingGroups.get(groupKey) ?? []),
          pair,
        ]);
      }
      for (const [groupKey, pending] of pendingGroups) {
        const pair = pending[0];
        const prefix = `consent-group:${groupKey}:`;
        if (
          await this.recentlyReminded(
            pref.userId,
            prefix,
            pref.reminderDays,
            now,
          )
        )
          continue;
        await this.deliver(
          pref.userId,
          `${prefix}${pref.userId}:${today}`,
          {
            title: 'Autorizaciones pendientes',
            body:
              pending.length > 1
                ? `Hay autorizaciones obligatorias pendientes para ${pending.length} alumnos de tu familia en una escuela. Revisa cada perfil. El uso de imagen sigue siendo opcional.`
                : 'Revisa las autorizaciones obligatorias para participar. El uso de imagen sigue siendo opcional.',
            url:
              pair.studentId === pref.userId
                ? '/student/autorizaciones'
                : `/familia?hijo=${pair.studentId}&dojo=${pair.dojoId}&ver=firmas`,
          },
          audience.devices.get(pref.userId) ?? [],
        );
      }
    }
  }

  /** A leased durable outbox also covers promotions made by the scheduler and roster changes. */
  async runMakeupNotifications(now = new Date()) {
    if (this.makeupRunning) return;
    this.makeupRunning = true;
    try {
      const candidates = await this.prisma.makeupNotification.findMany({
        where: { processedAt: null, nextAttemptAt: { lte: now } },
        orderBy: { createdAt: 'asc' },
        take: 30,
      });
      for (const event of candidates) {
        const claim = await this.prisma.makeupNotification.updateMany({
          where: {
            id: event.id,
            processedAt: null,
            nextAttemptAt: { lte: now },
          },
          data: {
            nextAttemptAt: new Date(now.getTime() + 5 * 60_000),
            attempts: { increment: 1 },
          },
        });
        if (!claim.count) continue;
        try {
          const notice = await this.prisma.absenceNotice.findUnique({
            where: { id: event.noticeId },
            include: {
              dojo: { select: { name: true } },
              student: { select: { name: true } },
            },
          });
          // Ignore superseded reservations, and re-check membership/links at delivery time.
          if (
            notice &&
            notice.makeupNoticeVersion === event.version &&
            notice.makeupStatus === event.state &&
            notice.makeupDate?.getTime() === event.makeupDate.getTime() &&
            notice.makeupSlotId === event.makeupSlotId &&
            (await this.prisma.dojoMembership
              .findUnique({
                where: {
                  userId_dojoId: {
                    dojoId: notice.dojoId,
                    userId: notice.studentId,
                  },
                },
              })
              .then((row) => row?.role === DojoRole.STUDENT))
          ) {
            const [baseSlot, links] = await Promise.all([
              this.prisma.classSlot.findFirst({
                where: { id: event.makeupSlotId, dojoId: notice.dojoId },
              }),
              this.prisma.guardianLink.findMany({
                where: { studentId: notice.studentId, dojoId: notice.dojoId },
                select: { guardianId: true },
              }),
            ]);
            const changes = await calendarChanges(
              this.prisma,
              [notice.dojoId],
              event.makeupDate.toISOString().slice(0, 10),
              event.makeupDate.toISOString().slice(0, 10),
            );
            const slot = baseSlot
              ? sessionOverride(
                  {
                    ...baseSlot,
                    id: event.makeupSlotId,
                    dojoId: notice.dojoId,
                  },
                  event.makeupDate.toISOString().slice(0, 10),
                  changes,
                )
              : null;
            if (
              event.state === 'CONFIRMED' &&
              ((baseSlot && !slot) ||
                !(await eligibleOn(
                  this.prisma,
                  notice.dojoId,
                  notice.studentId,
                  event.makeupDate,
                )))
            ) {
              await this.prisma.makeupNotification.update({
                where: { id: event.id },
                data: { processedAt: new Date() },
              });
              continue;
            }
            const audience = await this.audience([
              notice.studentId,
              ...links.map((link) => link.guardianId),
            ]);
            if (!(await this.ensureKeys()))
              throw new Error('Push no disponible');
            let failed = false;
            for (const userId of new Set([
              notice.studentId,
              ...links.map((link) => link.guardianId),
            ])) {
              if (!allowsNotice(audience.prefs.get(userId) ?? null, 'class'))
                continue;
              const message = makeupNotice({
                state: event.state,
                dojoName: notice.dojo.name,
                date: event.makeupDate.toISOString().slice(0, 10),
                className: slot?.name ?? 'Clase',
                time: slot?.startTime ?? '',
                childName:
                  userId === notice.studentId ? undefined : notice.student.name,
              });
              if (
                !(await this.deliver(
                  userId,
                  `makeup:${event.id}:${userId}`,
                  message,
                  audience.devices.get(userId) ?? [],
                ))
              )
                failed = true;
            }
            if (failed) throw new Error('Envío pendiente');
          }
          await this.prisma.makeupNotification.update({
            where: { id: event.id },
            data: { processedAt: new Date() },
          });
        } catch {
          // Bounded backoff; no reasons, names or push tokens enter logs.
          await this.prisma.makeupNotification.updateMany({
            where: { id: event.id, processedAt: null },
            data: {
              nextAttemptAt: new Date(
                now.getTime() +
                  Math.min(60, 2 ** Math.min(event.attempts, 6)) * 60_000,
              ),
            },
          });
        }
      }
    } catch {
      this.logger.warn(
        'No se pudo procesar la cola de avisos de recuperaciones',
      );
    } finally {
      this.makeupRunning = false;
    }
  }

  private async remindWeeklyClasses(
    day: string,
    when: 'eve' | 'day',
    now: Date,
  ) {
    const weekday = new Date(day).getUTCDay() || 7;
    const slots = await this.prisma.classSlot.findMany({
      where: { archivedAt: null, weekday },
      include: { dojo: { select: { name: true } } },
    });
    if (!slots.length) return;
    const dojoIds = [...new Set(slots.map((s) => s.dojoId))];
    const changes = await calendarChanges(this.prisma, dojoIds, day, day);
    const effective = slots
      .map((s) => sessionOverride(s, day, changes))
      .filter(
        (s): s is NonNullable<typeof s> =>
          !!s &&
          (day !== nowInChile(now).date || s.startTime > nowInChile(now).time),
      );
    if (!effective.length) return;
    const members = await this.prisma.dojoMembership.findMany({
      where: { dojoId: { in: dojoIds }, role: 'STUDENT' },
      select: { userId: true, dojoId: true },
    });
    const continuityByDojo = new Map(
      await Promise.all(
        dojoIds.map(
          async (dojoId) =>
            [
              dojoId,
              await loadContinuityEvents(
                this.prisma,
                dojoId,
                members
                  .filter((member) => member.dojoId === dojoId)
                  .map((member) => member.userId),
              ),
            ] as const,
        ),
      ),
    );
    const [links, makeups] = await Promise.all([
      this.prisma.guardianLink.findMany({
        where: {
          OR: members.map((m) => ({ studentId: m.userId, dojoId: m.dojoId })),
        },
        select: { guardianId: true, studentId: true, dojoId: true },
      }),
      this.prisma.absenceNotice.findMany({
        where: {
          dojoId: { in: dojoIds },
          status: 'JUSTIFIED',
          OR: [
            { makeupDate: parseDay(day), makeupStatus: 'CONFIRMED' },
            { date: parseDay(day) },
          ],
        },
        select: {
          dojoId: true,
          studentId: true,
          makeupSlotId: true,
          makeupStatus: true,
          makeupDate: true,
          date: true,
          slotId: true,
        },
      }),
    ]);
    const targets = new Map<
      string,
      {
        userId: string;
        dojoId: string;
        dojoName: string;
        classes: Set<string>;
        guardian: boolean;
      }
    >();
    for (const member of members)
      for (const session of effective.filter(
        (s) =>
          s.dojoId === member.dojoId &&
          studentStateOn(
            continuityByDojo.get(member.dojoId)?.get(member.userId) ?? [],
            day,
          ) === 'ACTIVE' &&
          !makeups.some(
            (m) =>
              m.studentId === member.userId &&
              m.dojoId === s.dojoId &&
              m.date.toISOString().slice(0, 10) === day &&
              (!m.slotId || m.slotId === s.id),
          ) &&
          (!s.rosterConfigured ||
            s.studentIds.includes(member.userId) ||
            makeups.some(
              (m) =>
                m.studentId === member.userId &&
                m.dojoId === s.dojoId &&
                m.makeupSlotId === s.id &&
                m.makeupStatus === 'CONFIRMED' &&
                m.makeupDate?.toISOString().slice(0, 10) === day,
            )),
      )) {
        for (const userId of new Set([
          member.userId,
          ...links
            .filter(
              (l) =>
                l.studentId === member.userId && l.dojoId === member.dojoId,
            )
            .map((l) => l.guardianId),
        ])) {
          const key = `${userId}:${member.dojoId}`,
            target = targets.get(key) ?? {
              userId,
              dojoId: member.dojoId,
              dojoName: session.dojo.name,
              classes: new Set<string>(),
              guardian: userId !== member.userId,
            };
          target.classes.add(
            `${session.name} ${session.startTime}${session.calendarNote ? ' · Horario actualizado' : ''}`,
          );
          targets.set(key, target);
        }
      }
    const audience = await this.audience([
      ...new Set([...targets.values()].map((t) => t.userId)),
    ]);
    for (const target of targets.values()) {
      if (!allowsNotice(audience.prefs.get(target.userId) ?? null, 'class'))
        continue;
      await this.deliver(
        target.userId,
        `weekly-class:${target.dojoId}:${target.userId}:${day}:${when}`,
        {
          title: when === 'eve' ? 'Clases de mañana' : 'Clases de hoy',
          body: `${target.dojoName} · ${[...target.classes].join(' · ')}`.slice(
            0,
            250,
          ),
          url: target.guardian ? '/familia?ver=agenda' : '/student/clases',
        },
        audience.devices.get(target.userId) ?? [],
      );
    }
  }

  private async remindClasses(day: string, slot: 'eve' | 'day') {
    const events = await this.prisma.dojoEvent.findMany({
      where: { date: parseDay(day) },
      include: { dojo: { select: { name: true } } },
    });
    if (!events.length) return;

    const memberships = await this.prisma.dojoMembership.findMany({
      where: { dojoId: { in: events.map((event) => event.dojoId) } },
      select: { userId: true, dojoId: true, role: true },
    });
    const students = memberships.filter(
      (member) => member.role === DojoRole.STUDENT,
    );
    const links = students.length
      ? await this.prisma.guardianLink.findMany({
          where: {
            OR: students.map((member) => ({
              studentId: member.userId,
              dojoId: member.dojoId,
            })),
          },
          select: {
            guardianId: true,
            studentId: true,
            dojoId: true,
            student: { select: { name: true } },
          },
        })
      : [];
    const audience = await this.audience([
      ...memberships.map((item) => item.userId),
      ...links.map((link) => link.guardianId),
    ]);

    for (const event of events) {
      for (const member of memberships.filter(
        (item) => item.dojoId === event.dojoId,
      )) {
        if (!allowsNotice(audience.prefs.get(member.userId) ?? null, 'class'))
          continue;
        const devices = audience.devices.get(member.userId) ?? [];
        await this.deliver(
          member.userId,
          `class:${event.id}:${member.userId}:${day}:${slot}`,
          classNotice({
            when: slot,
            title: event.title,
            time: event.time,
            place: event.place,
            dojoName: event.dojo.name,
            dojoId: event.dojoId,
            role: member.role,
          }),
          devices,
        );
      }
      for (const link of links.filter((link) => link.dojoId === event.dojoId)) {
        if (!allowsNotice(audience.prefs.get(link.guardianId) ?? null, 'class'))
          continue;
        const message = classNotice({
          when: slot,
          title: event.title,
          time: event.time,
          place: event.place,
          dojoName: event.dojo.name,
          dojoId: event.dojoId,
          role: DojoRole.STUDENT,
        });
        await this.deliver(
          link.guardianId,
          `class:${event.id}:${link.guardianId}:${link.studentId}:${day}:${slot}`,
          {
            ...message,
            body: `${link.student.name} · ${message.body}`,
            url: `/familia?hijo=${link.studentId}&dojo=${event.dojoId}&ver=clases`,
          },
          audience.devices.get(link.guardianId) ?? [],
        );
      }
    }
  }

  private async remindFees(today: string) {
    const tomorrow = shiftDay(today, 1);
    const late = shiftDay(today, -DUE_LATE_AFTER_DAYS);
    const entries = await this.prisma.ledgerEntry.findMany({
      where: {
        kind: LedgerKind.INCOME,
        status: LedgerStatus.PENDING,
        dueOn: { in: [parseDay(today), parseDay(tomorrow), parseDay(late)] },
      },
      select: {
        id: true,
        dojoId: true,
        title: true,
        category: true,
        dueOn: true,
        studentId: true,
        period: true,
        amountCents: true,
        dojo: { select: { name: true } },
        student: { select: { name: true, birthDate: true, accessMode: true } },
      },
    });
    if (!entries.length) return;

    const memberships = await this.prisma.dojoMembership.findMany({
      where: {
        dojoId: { in: entries.map((entry) => entry.dojoId) },
        role: { in: [DojoRole.PROFESSOR, DojoRole.INSTRUCTOR] },
      },
      select: { userId: true, dojoId: true },
    });
    const dues = entries.filter((entry) => entry.studentId && entry.period);
    const links = dues.length
      ? await this.prisma.guardianLink.findMany({
          where: {
            paymentResponsible: true,
            OR: dues.map((entry) => ({
              studentId: entry.studentId!,
              dojoId: entry.dojoId,
            })),
          },
          select: { guardianId: true, studentId: true, dojoId: true },
        })
      : [];
    const audience = await this.audience([
      ...memberships.map((item) => item.userId),
      ...dues.map((entry) => entry.studentId!),
      ...links.map((link) => link.guardianId),
    ]);
    const send = async (userId: string, key: string, message: PushMessage) => {
      if (!allowsNotice(audience.prefs.get(userId) ?? null, 'fee')) return;
      const prefix =
        key.startsWith('due:') || key.startsWith('fee:')
          ? key.split(':').slice(0, 2).join(':') + ':'
          : key.startsWith('dues:')
            ? key.split(':').slice(0, 2).join(':') + ':'
            : key;
      if (
        await this.recentlyReminded(
          userId,
          prefix,
          audience.prefs.get(userId)?.reminderDays ?? 1,
        )
      )
        return;
      await this.deliver(
        userId,
        key,
        message,
        audience.devices.get(userId) ?? [],
      );
    };

    for (const entry of entries) {
      if (entry.studentId && entry.period) continue;
      const due = entry.dueOn ? dayKey(entry.dueOn) : null;
      if (due !== today && due !== tomorrow) continue;
      const dueToday = due === today;
      for (const member of memberships.filter(
        (item) => item.dojoId === entry.dojoId,
      )) {
        await send(
          member.userId,
          `fee:${entry.id}:${member.userId}:${dueToday ? 'today' : 'tomorrow'}`,
          feeNotice({
            dueToday,
            title: entry.title,
            categoryLabel: categoryLabel('INCOME', entry.category),
            dojoId: entry.dojoId,
          }),
        );
      }
    }

    const staffCounts = new Map<
      string,
      { dojoId: string; dueToday: boolean; count: number }
    >();
    for (const entry of dues) {
      const stage = entry.dueOn ? dueStage(dayKey(entry.dueOn), today) : null;
      if (!stage) continue;
      if (stage !== 'late') {
        const key = `${entry.dojoId}:${stage}`;
        const row = staffCounts.get(key) ?? {
          dojoId: entry.dojoId,
          dueToday: stage === 'today',
          count: 0,
        };
        row.count += 1;
        staffCounts.set(key, row);
      }
      const base = {
        stage,
        dojoName: entry.dojo.name,
        period: periodLabel(entry.period!),
        amountCents: entry.amountCents,
      };
      const stamp = `due:${entry.id}:${stage}`;
      if (entry.student && !guardianManaged(entry.student))
        await send(
          entry.studentId!,
          `${stamp}:${entry.studentId}`,
          dueNotice(base),
        );
      for (const link of links) {
        if (link.studentId !== entry.studentId || link.dojoId !== entry.dojoId)
          continue;
        if (link.guardianId === entry.studentId) continue;
        await send(link.guardianId, `${stamp}:${link.guardianId}`, {
          ...dueNotice({
            ...base,
            childName: entry.student?.name ?? undefined,
          }),
          url: `/familia?hijo=${entry.studentId}&dojo=${entry.dojoId}&ver=pagos`,
        });
      }
    }

    for (const row of staffCounts.values()) {
      const stage = row.dueToday ? 'today' : 'tomorrow';
      for (const member of memberships.filter(
        (item) => item.dojoId === row.dojoId,
      )) {
        await send(
          member.userId,
          `dues:${row.dojoId}:${today}:${stage}:${member.userId}`,
          staffDuesNotice(row),
        );
      }
    }
  }

  private async audience(userIds: string[]) {
    const ids = [...new Set(userIds)];
    const prefs = new Map<string, PrefRow>();
    const devices = new Map<string, DeviceRow[]>();
    if (!ids.length) return { prefs, devices };

    const [prefRows, deviceRows] = await Promise.all([
      this.prisma.pushPreference.findMany({ where: { userId: { in: ids } } }),
      this.prisma.pushDevice.findMany({ where: { userId: { in: ids } } }),
    ]);
    for (const pref of prefRows) prefs.set(pref.userId, pref);
    for (const device of deviceRows) {
      const list = devices.get(device.userId) ?? [];
      list.push(device);
      devices.set(device.userId, list);
    }
    return { prefs, devices };
  }

  async notifyDocumentRenewals(userId: string, key: string, url: string) {
    const devices = await this.prisma.pushDevice.findMany({
      where: { userId },
    });
    if (!devices.length) return false;
    return this.deliver(
      userId,
      key,
      {
        title: 'Documentos de tu escuela',
        body: 'Hay documentación por revisar. Entra a Dojirapp para consultar el detalle.',
        url,
      },
      devices,
    );
  }

  async notifyInventory(userId: string, key: string, dojoId: string) {
    const devices = await this.prisma.pushDevice.findMany({
      where: { userId },
    });
    if (!devices.length) return false;
    return this.deliver(
      userId,
      key,
      {
        title: 'Inventario de tu escuela',
        body: 'Hay material que necesita revisión. Consulta el inventario en Dojirapp.',
        url: `/dojos/${dojoId}/gestion/inventario`,
      },
      devices,
    );
  }

  async notifyFamilySurvey(
    userId: string,
    dojoId: string,
    key: string,
    reminder: boolean,
  ) {
    const devices = await this.prisma.pushDevice.findMany({
      where: { userId },
    });
    if (!devices.length) return false;
    return this.deliver(
      userId,
      key,
      {
        title: reminder ? 'Encuesta por responder' : 'Encuesta de tu escuela',
        body: reminder
          ? 'Hay una encuesta próxima a cerrar. Entra a Dojirapp para revisarla.'
          : 'Tu escuela publicó una encuesta. Entra a Dojirapp para responder.',
        url: `/encuestas?dojo=${encodeURIComponent(dojoId)}`,
      },
      devices,
    );
  }

  async notifySchoolAnnouncement(userId: string, key: string) {
    const devices = await this.prisma.pushDevice.findMany({
      where: { userId },
    });
    if (!devices.length) return false;
    return this.deliver(
      userId,
      key,
      {
        title: 'Comunicado de tu escuela',
        body: 'Tienes un nuevo aviso en Dojirapp. Entra para revisarlo.',
        url: '/',
      },
      devices,
    );
  }

  private async deliver(
    userId: string,
    dedupeKey: string,
    message: PushMessage,
    devices: DeviceRow[],
  ) {
    if (!devices.length) return true;
    if (!(await this.claim(dedupeKey, userId))) return true;
    let sent = 0;
    for (const device of devices) {
      const diagnostic = await this.beginDiagnostic(
        userId,
        dedupeKey,
        device.kind === 'fcm' ? 'fcm' : 'web',
      );
      if (device.kind === 'fcm') {
        const result = await sendFcm(device.endpoint, message);
        await this.finishDiagnostic(
          diagnostic,
          result === 'sent'
            ? 'PROVIDER_ACCEPTED'
            : result === 'drop'
              ? 'EXPIRED_DEVICE'
              : result === 'skip'
                ? 'NOT_CONFIGURED'
                : 'RETRYABLE_FAILURE',
        );
        if (result === 'sent') sent += 1;
        if (result === 'drop') {
          try {
            await this.prisma.pushDevice.delete({
              where: { endpoint: device.endpoint },
            });
          } catch {
            // Another tick already removed the token.
          }
        }
        continue;
      }
      const result = await this.sendWeb(device, message);
      await this.finishDiagnostic(diagnostic, result);
      if (result === 'PROVIDER_ACCEPTED') sent += 1;
    }
    if (sent === 0) await this.release(dedupeKey);
    return sent > 0;
  }

  private async claim(dedupeKey: string, userId: string) {
    try {
      await this.prisma.pushDelivery.create({ data: { dedupeKey, userId } });
      return true;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      )
        return false;
      throw err;
    }
  }

  private async release(dedupeKey: string) {
    try {
      await this.prisma.pushDelivery.delete({ where: { dedupeKey } });
    } catch {
      // Claim already gone.
    }
  }

  private async sendWeb(device: DeviceRow, message: PushMessage) {
    try {
      await webpush.sendNotification(
        {
          endpoint: device.endpoint,
          keys: { p256dh: device.p256dh, auth: device.auth },
        },
        JSON.stringify(message),
      );
      return 'PROVIDER_ACCEPTED' as const;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        try {
          await this.prisma.pushDevice.delete({
            where: { endpoint: device.endpoint },
          });
        } catch {
          // The browser already dropped it, or another tick removed the row.
        }
        return 'EXPIRED_DEVICE' as const;
      }
      this.logger.warn('El proveedor rechazó temporalmente un aviso web');
      return 'RETRYABLE_FAILURE' as const;
    }
  }

  private async beginDiagnostic(
    userId: string,
    key: string,
    transport: string,
  ) {
    const prefix = key.split(':')[0];
    const category = [
      'exam',
      'report',
      'class',
      'weekly',
      'fee',
      'due',
      'consent',
      'makeup',
      'inventory',
      'documents',
      'announcement',
    ].includes(prefix)
      ? prefix
      : 'other';
    try {
      const row = await this.prisma.pushDiagnostic.create({
        data: { userId, category, transport, state: 'PENDING' },
        select: { id: true },
      });
      return row.id;
    } catch {
      this.logger.warn('No se pudo registrar el diagnóstico del aviso');
      return null;
    }
  }
  private async finishDiagnostic(id: string | null, state: string) {
    if (!id) return;
    try {
      await this.prisma.pushDiagnostic.update({
        where: { id },
        data: { state },
      });
    } catch {
      this.logger.warn('No se pudo finalizar el diagnóstico del aviso');
    }
  }
  async diagnostics(actorId: string, scope: string, cursor?: string) {
    if (scope !== 'mine' && scope !== 'all')
      throw new BadRequestException('Ámbito inválido');
    if (scope === 'all') {
      const actor = await this.prisma.user.findUnique({
        where: { id: actorId },
        select: { role: true },
      });
      if (actor?.role !== 'ADMIN')
        throw new ForbiddenException(
          'Solo administración puede revisar avisos de otras cuentas',
        );
    }
    const where = {
      ...(scope === 'all' ? {} : { userId: actorId }),
      createdAt: { gte: new Date(Date.now() - 30 * 86400000) },
    };
    if (
      cursor &&
      !(await this.prisma.pushDiagnostic.findFirst({
        where: { ...where, id: cursor },
        select: { id: true },
      }))
    )
      throw new BadRequestException('Página no disponible');
    const [rows, summary] = await Promise.all([
      this.prisma.pushDiagnostic.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 51,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true,
          category: true,
          transport: true,
          state: true,
          createdAt: true,
          ...(scope === 'all' ? { userId: true } : {}),
        },
      }),
      this.prisma.pushDiagnostic.groupBy({
        by: ['state'],
        where,
        _count: { _all: true },
      }),
    ]);
    return {
      rows: rows.slice(0, 50),
      nextCursor: rows.length > 50 ? rows[49].id : null,
      summary: summary.map((s) => ({ state: s.state, count: s._count._all })),
      meaning:
        'Aceptado por proveedor no confirma recepción ni lectura en el teléfono.',
    };
  }

  private async ensureKeys() {
    if (this.ready && this.publicKey) return true;
    const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
    const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
    let publicKey = envPublic || '';
    let privateKey = envPrivate || '';

    if (!publicKey || !privateKey) {
      const stored = await this.prisma.pushVapidKey.findUnique({
        where: { id: 'default' },
      });
      if (stored) {
        publicKey = stored.publicKey;
        privateKey = stored.privateKey;
      } else {
        const generated = webpush.generateVAPIDKeys();
        try {
          await this.prisma.pushVapidKey.create({
            data: {
              id: 'default',
              publicKey: generated.publicKey,
              privateKey: generated.privateKey,
            },
          });
          publicKey = generated.publicKey;
          privateKey = generated.privateKey;
          this.logger.log('Created VAPID keys for phone notices');
        } catch {
          const again = await this.prisma.pushVapidKey.findUnique({
            where: { id: 'default' },
          });
          if (!again) return false;
          publicKey = again.publicKey;
          privateKey = again.privateKey;
        }
      }
    }

    const subject =
      process.env.VAPID_SUBJECT?.trim() || 'mailto:privacidad@dojirapp.cl';
    webpush.setVapidDetails(subject, publicKey, privateKey);
    this.publicKey = publicKey;
    this.ready = true;
    return true;
  }
}
