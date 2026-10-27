import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  guardianManaged,
  isManagedEmail,
} from '../authorization/student-access';
import { isDemoEmail } from '../demo/demo.catalog';
import { MailService } from '../mail/mail.service';
import { appPublicUrl } from '../mail/mail.templates';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from '../push/push.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';

type SurveyNoticeSettings = {
  id: string;
  dojoId: string;
  notifyOnPublish: boolean;
  reminderDaysBefore: number | null;
  noticeChannels: string[];
};
type DispatchKind = 'PUBLISHED' | 'REMINDER';
const DAY = 86400000;

/** This is a recipient list, not a new consent or a modification of preferences. */
export async function surveyNoticeAudience(
  tx: Prisma.TransactionClient,
  dojoId: string,
) {
  const [members, links] = await Promise.all([
    tx.dojoMembership.findMany({
      where: { dojoId, role: 'STUDENT' },
      select: {
        user: {
          select: {
            id: true,
            email: true,
            emailVerifiedAt: true,
            birthDate: true,
            accessMode: true,
          },
        },
      },
    }),
    tx.guardianLink.findMany({
      where: {
        dojoId,
        student: { dojoMemberships: { some: { dojoId, role: 'STUDENT' } } },
      },
      select: {
        studentId: true,
        guardian: {
          select: {
            id: true,
            email: true,
            emailVerifiedAt: true,
            birthDate: true,
            accessMode: true,
          },
        },
      },
    }),
  ]);
  const states = await loadContinuityEvents(tx, dojoId, [
    ...members.map((row) => row.user.id),
    ...links.map((row) => row.studentId),
  ]);
  const current = (studentId: string) =>
    studentStateOn(states.get(studentId) ?? [], nowInChile().date) !==
    'WITHDRAWN';
  return [
    ...new Map(
      [
        ...members.filter((row) => current(row.user.id)).map((row) => row.user),
        ...links
          .filter((row) => current(row.studentId))
          .map((row) => row.guardian),
      ]
        .filter(
          (user) =>
            !guardianManaged(user) &&
            !!user.emailVerifiedAt &&
            !isManagedEmail(user.email) &&
            !isDemoEmail(user.email),
        )
        .map((user) => [user.id, user]),
    ).values(),
  ];
}

/** Called in the publication transaction; a restart cannot lose the queued notices. */
export async function queueSurveyNotices(
  tx: Prisma.TransactionClient,
  survey: SurveyNoticeSettings,
  kind: DispatchKind,
) {
  if (
    !survey.noticeChannels.length ||
    (kind === 'PUBLISHED' && !survey.notifyOnPublish) ||
    (kind === 'REMINDER' && survey.reminderDaysBefore == null)
  )
    return;
  const audience = await surveyNoticeAudience(tx, survey.dojoId);
  if (!audience.length) return;
  const [preferences, answered] = await Promise.all([
    tx.announcementPreference.findMany({
      where: {
        dojoId: survey.dojoId,
        userId: { in: audience.map((user) => user.id) },
      },
    }),
    tx.familySurveyResponse.findMany({
      where: { surveyId: survey.id },
      select: { actorId: true },
    }),
  ]);
  const respondents = new Set(answered.map((row) => row.actorId));
  const targets = preferences.flatMap((preference) =>
    respondents.has(preference.userId)
      ? []
      : survey.noticeChannels
          .filter((channel) =>
            channel === 'EMAIL'
              ? preference.emailOn
              : channel === 'PUSH' && preference.pushOn,
          )
          .map((channel) => ({
            surveyId: survey.id,
            userId: preference.userId,
            kind,
            channel,
          })),
  );
  if (targets.length)
    await tx.surveyNoticeDispatch.createMany({
      data: targets,
      skipDuplicates: true,
    });
}

@Injectable()
export class SurveyNotificationsService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(SurveyNotificationsService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly push: PushService,
  ) {}
  onModuleInit() {
    if (process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(
      () =>
        void this.work().catch(() =>
          this.logger.warn(
            'No se pudo completar el procesamiento de avisos de encuestas.',
          ),
        ),
      60000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async work(now = new Date()) {
    if (this.running) return;
    this.running = true;
    try {
      const today = nowInChile(now).date;
      // Notice metadata is operational: retain it for at most 90 days after
      // closure/archive or the configured deadline, without deleting answers.
      const retentionCutoff = new Date(now.getTime() - 90 * DAY);
      await this.prisma.surveyNoticeDispatch.deleteMany({
        where: {
          survey: {
            OR: [
              { status: 'CLOSED', closedAt: { lte: retentionCutoff } },
              { status: 'ARCHIVED', archivedAt: { lte: retentionCutoff } },
              { closesOn: { lt: new Date(nowInChile(retentionCutoff).date) } },
            ],
          },
        },
      });
      const surveys = await this.prisma.familySurvey.findMany({
        where: {
          status: 'PUBLISHED',
          reminderDaysBefore: { not: null },
          closesOn: {
            gte: new Date(today),
            lte: new Date(Date.parse(today) + 7 * DAY),
          },
        },
        orderBy: { id: 'asc' },
      });
      for (const survey of surveys) {
        if (
          !survey.closesOn ||
          survey.reminderDaysBefore == null ||
          !survey.publishedAt
        )
          continue;
        const due = new Date(
          survey.closesOn.getTime() - survey.reminderDaysBefore * DAY,
        )
          .toISOString()
          .slice(0, 10);
        // Avoid a publication and a reminder on the same Chilean day.
        if (due > today || nowInChile(survey.publishedAt).date >= today)
          continue;
        await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "FamilySurvey" WHERE "id"=${survey.id} FOR UPDATE`;
          const current = await tx.familySurvey.findFirst({
            where: {
              id: survey.id,
              status: 'PUBLISHED',
              closesOn: { gte: new Date(today) },
            },
          });
          if (current) await queueSurveyNotices(tx, current, 'REMINDER');
        });
      }
      // A crashed sender can retry with the same provider idempotency key.
      await this.prisma.surveyNoticeDispatch.updateMany({
        where: {
          status: 'SENDING',
          claimedAt: { lt: new Date(now.getTime() - 5 * 60000) },
        },
        data: { status: 'PENDING', claimedAt: null },
      });
      await this.prisma.surveyNoticeDispatch.updateMany({
        where: {
          status: { in: ['PENDING', 'SENDING'] },
          OR: [
            { attempts: { gte: 5 } },
            { createdAt: { lt: new Date(now.getTime() - 20 * 3600000) } },
          ],
        },
        data: { status: 'FAILED', claimedAt: null },
      });
      const jobs = await this.prisma.surveyNoticeDispatch.findMany({
        where: {
          status: 'PENDING',
          attempts: { lt: 5 },
          nextAttemptAt: { lte: now },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: 50,
        include: { survey: true },
      });
      for (const job of jobs) {
        const claim = await this.prisma.surveyNoticeDispatch.updateMany({
          where: { id: job.id, status: 'PENDING' },
          data: {
            status: 'SENDING',
            attempts: { increment: 1 },
            claimedAt: now,
          },
        });
        if (claim.count !== 1) continue;
        try {
          const [survey, recipient, preference, response, sender] =
            await Promise.all([
              this.prisma.familySurvey.findFirst({
                where: {
                  id: job.surveyId,
                  status: 'PUBLISHED',
                  OR: [
                    { closesOn: null },
                    { closesOn: { gte: new Date(today) } },
                  ],
                },
              }),
              this.prisma.user.findUnique({
                where: { id: job.userId },
                select: {
                  id: true,
                  email: true,
                  emailVerifiedAt: true,
                  birthDate: true,
                  accessMode: true,
                },
              }),
              this.prisma.announcementPreference.findUnique({
                where: {
                  dojoId_userId: {
                    dojoId: job.survey.dojoId,
                    userId: job.userId,
                  },
                },
              }),
              this.prisma.familySurveyResponse.findUnique({
                where: {
                  surveyId_actorId: {
                    surveyId: job.surveyId,
                    actorId: job.userId,
                  },
                },
                select: { id: true },
              }),
              this.prisma.dojoMembership.findFirst({
                where: {
                  dojoId: job.survey.dojoId,
                  role: 'PROFESSOR',
                  user: { emailVerifiedAt: { not: null } },
                },
                select: { id: true },
              }),
            ]);
          const selected =
            survey &&
            survey.noticeChannels.includes(job.channel) &&
            (job.kind === 'PUBLISHED'
              ? survey.notifyOnPublish
              : survey.reminderDaysBefore != null);
          const eligible =
            selected &&
            sender &&
            recipient &&
            !guardianManaged(recipient) &&
            recipient.emailVerifiedAt &&
            !isManagedEmail(recipient.email) &&
            !isDemoEmail(recipient.email) &&
            !response &&
            (await this.recipientLinked(job.survey.dojoId, job.userId));
          const enabled =
            job.channel === 'EMAIL'
              ? preference?.emailOn
              : job.channel === 'PUSH' && preference?.pushOn;
          if (!eligible || !enabled || !recipient) {
            await this.finish(job.id, 'SKIPPED');
            continue;
          }
          const reminder = job.kind === 'REMINDER';
          if (
            job.channel === 'PUSH' &&
            !(await this.prisma.pushDevice.count({
              where: { userId: job.userId },
            }))
          ) {
            await this.finish(job.id, 'SKIPPED');
            continue;
          }
          const key = `survey:${job.id}`;
          const text = reminder
            ? 'Hay una encuesta de tu escuela próxima a cerrar. Entra a Dojirapp para revisarla si aún deseas responder.'
            : 'Tu escuela publicó una encuesta. Entra a Dojirapp para revisarla y responder si lo deseas.';
          const success =
            job.channel === 'EMAIL'
              ? await this.mail.send(
                  {
                    to: recipient.email,
                    subject: reminder
                      ? 'Recordatorio de encuesta de tu escuela'
                      : 'Nueva encuesta de tu escuela',
                    text: `${text}\n${appPublicUrl()}/encuestas?dojo=${encodeURIComponent(job.survey.dojoId)}`,
                    html: `<p>${text}</p><p>Entra a tu cuenta de Dojirapp para consultar las encuestas.</p>`,
                  },
                  `survey/${job.id}`,
                )
              : await this.push.notifyFamilySurvey(
                  job.userId,
                  job.survey.dojoId,
                  key,
                  reminder,
                );
          if (success) await this.finish(job.id, 'SENT', now);
          else await this.retry(job.id, job.attempts + 1, now);
        } catch {
          await this.retry(job.id, job.attempts + 1, now);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async recipientLinked(dojoId: string, userId: string) {
    const member = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
      select: { role: true },
    });
    const links = await this.prisma.guardianLink.findMany({
      where: {
        dojoId,
        guardianId: userId,
        student: { dojoMemberships: { some: { dojoId, role: 'STUDENT' } } },
      },
      select: { studentId: true },
    });
    const ids = [
      ...(member?.role === 'STUDENT' ? [userId] : []),
      ...links.map((link) => link.studentId),
    ];
    const states = await loadContinuityEvents(this.prisma, dojoId, ids);
    return ids.some(
      (id) =>
        studentStateOn(states.get(id) ?? [], nowInChile().date) !== 'WITHDRAWN',
    );
  }
  private async finish(id: string, status: 'SENT' | 'SKIPPED', now?: Date) {
    await this.prisma.surveyNoticeDispatch.updateMany({
      where: { id, status: 'SENDING' },
      data: {
        status,
        claimedAt: null,
        ...(status === 'SENT' ? { sentAt: now ?? new Date() } : {}),
      },
    });
  }
  private async retry(id: string, attempts: number, now: Date) {
    await this.prisma.surveyNoticeDispatch.updateMany({
      where: { id, status: 'SENDING' },
      data: {
        status: attempts >= 5 ? 'FAILED' : 'PENDING',
        claimedAt: null,
        nextAttemptAt: new Date(
          now.getTime() + Math.min(60, 2 ** attempts) * 60000,
        ),
      },
    });
  }
}
