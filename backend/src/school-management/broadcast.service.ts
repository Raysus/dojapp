import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { isMinor, isManagedEmail } from '../authorization/student-access';
import { isDemoEmail } from '../demo/demo.catalog';
import { MailService } from '../mail/mail.service';
import { appPublicUrl } from '../mail/mail.templates';
import { PushService } from '../push/push.service';
import { BroadcastDto, NoticePreferenceDto } from './management.dto';
@Injectable()
export class BroadcastService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly mail: MailService,
    private readonly push: PushService,
  ) {}
  onModuleInit() {
    if (process.env.JEST_WORKER_ID) return;
    this.timer = setInterval(() => void this.work().catch(() => {}), 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async eligible(dojoId: string, userId: string) {
    const m = await this.prisma.dojoMembership.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
    });
    if (m?.role === 'STUDENT') return true;
    const links = await this.prisma.guardianLink.findMany({
      where: { dojoId, guardianId: userId },
      include: { guardian: { select: { birthDate: true } } },
    });
    return (
      links.some((l) => !isMinor(l.guardian.birthDate)) &&
      (await this.prisma.dojoMembership.count({
        where: {
          dojoId,
          userId: { in: links.map((l) => l.studentId) },
          role: 'STUDENT',
        },
      })) > 0
    );
  }
  private async reader(dojoId: string, userId: string) {
    if (await this.eligible(dojoId, userId)) return;
    await this.authz.assertInstructorInDojo(userId, dojoId);
  }
  async preference(dojoId: string, userId: string) {
    await this.reader(dojoId, userId);
    const p = await this.prisma.announcementPreference.findUnique({
      where: { dojoId_userId: { dojoId, userId } },
    });
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { emailVerifiedAt: true, accessMode: true, email: true },
    });
    return {
      emailOn: p?.emailOn ?? false,
      pushOn: p?.pushOn ?? false,
      emailAvailable:
        this.mail.enabled &&
        !!u.emailVerifiedAt &&
        !isManagedEmail(u.email) &&
        u.accessMode !== 'MANAGED',
      pushDevices: await this.prisma.pushDevice.count({ where: { userId } }),
    };
  }
  async savePreference(
    dojoId: string,
    userId: string,
    dto: NoticePreferenceDto,
  ) {
    await this.reader(dojoId, userId);
    const state = await this.preference(dojoId, userId);
    if (dto.emailOn && !state.emailAvailable)
      throw new BadRequestException(
        'Necesitas un correo propio confirmado y envío de correo disponible',
      );
    await this.prisma.announcementPreference.upsert({
      where: { dojoId_userId: { dojoId, userId } },
      create: { dojoId, userId, ...dto },
      update: dto,
    });
    return { ok: true };
  }
  async report(dojoId: string, actorId: string, id: string) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const row = await this.prisma.schoolAnnouncement.findFirst({
      where: { id, dojoId },
    });
    if (!row) throw new BadRequestException('Comunicado no encontrado');
    const counts = await this.prisma.announcementDispatch.groupBy({
      by: ['channel', 'status'],
      where: { announcementId: id },
      _count: { _all: true },
    });
    const preferences = await this.prisma.announcementPreference.findMany({
      where: {
        dojoId,
        user: { announcementReceipts: { some: { announcementId: id } } },
      },
      select: { emailOn: true, pushOn: true },
    });
    return {
      mailAvailable: this.mail.enabled,
      optedEmail: preferences.filter((p) => p.emailOn).length,
      optedPush: preferences.filter((p) => p.pushOn).length,
      counts: counts.map((c) => ({
        channel: c.channel,
        status: c.status,
        count: c._count._all,
      })),
    };
  }
  async queue(dojoId: string, actorId: string, id: string, dto: BroadcastDto) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const sender = await this.prisma.dojoMembership.findFirst({
      where: {
        dojoId,
        role: 'PROFESSOR',
        user: { emailVerifiedAt: { not: null } },
      },
    });
    if (!sender)
      throw new ForbiddenException(
        'La escuela necesita un profesor con correo confirmado',
      );
    if (dto.channels.includes('EMAIL') && !this.mail.enabled)
      throw new BadRequestException('El envío de correo no está disponible');
    const row = await this.prisma.schoolAnnouncement.findFirst({
      where: { id, dojoId, active: true },
      include: { receipts: { select: { userId: true } } },
    });
    if (!row) throw new BadRequestException('Comunicado no disponible');
    const preferences = await this.prisma.announcementPreference.findMany({
      where: { dojoId, userId: { in: row.receipts.map((r) => r.userId) } },
    });
    const targets = preferences.flatMap((p) =>
      dto.channels
        .filter((c) => (c === 'EMAIL' ? p.emailOn : p.pushOn))
        .map((channel) => ({
          announcementId: id,
          userId: p.userId,
          channel,
          requestedById: actorId,
        })),
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "SchoolAnnouncement" WHERE "id"=${id} AND "dojoId"=${dojoId} FOR UPDATE`;
      const active = await tx.schoolAnnouncement.findFirst({
        where: { id, dojoId, active: true },
      });
      await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${actorId} FOR SHARE`;
      const actor = await tx.dojoMembership.findUnique({
        where: { userId_dojoId: { userId: actorId, dojoId } },
      });
      if (actor?.role !== 'PROFESSOR')
        throw new ForbiddenException('Tu acceso a la escuela cambió');
      if (!active) throw new BadRequestException('El comunicado fue retirado');
      await tx.announcementDispatch.createMany({
        data: targets,
        skipDuplicates: true,
      });
      if (dto.retryFailures)
        await tx.announcementDispatch.updateMany({
          where: {
            announcementId: id,
            channel: { in: dto.channels },
            status: 'FAILED',
            attempts: { lt: 5 },
            createdAt: { gte: new Date(Date.now() - 20 * 3600000) },
          },
          data: { status: 'PENDING' },
        });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'SchoolAnnouncement',
          entityId: id,
          action: 'ANNOUNCEMENT_CHANNELS_QUEUED',
          summary: `Canales solicitados: ${dto.channels.join(',')}`,
        },
      });
    });
    return this.report(dojoId, actorId, id);
  }
  private async work() {
    if (this.running) return;
    this.running = true;
    try {
      await this.prisma.announcementDispatch.updateMany({
        where: {
          status: 'SENDING',
          updatedAt: { lt: new Date(Date.now() - 5 * 60000) },
          createdAt: { gte: new Date(Date.now() - 20 * 3600000) },
          attempts: { lt: 5 },
        },
        data: { status: 'PENDING' },
      });
      await this.prisma.announcementDispatch.updateMany({
        where: {
          status: { in: ['PENDING', 'SENDING'] },
          OR: [
            { createdAt: { lt: new Date(Date.now() - 20 * 3600000) } },
            { attempts: { gte: 5 } },
          ],
        },
        data: { status: 'FAILED' },
      });
      const rows = await this.prisma.announcementDispatch.findMany({
        where: { status: 'PENDING', attempts: { lt: 5 } },
        orderBy: { createdAt: 'asc' },
        take: 20,
        include: {
          announcement: true,
          user: {
            select: { email: true, emailVerifiedAt: true, accessMode: true },
          },
        },
      });
      for (const row of rows) {
        const claim = await this.prisma.announcementDispatch.updateMany({
          where: { id: row.id, status: 'PENDING' },
          data: { status: 'SENDING', attempts: { increment: 1 } },
        });
        if (!claim.count) continue;
        let status = 'SKIPPED';
        try {
          const p = await this.prisma.announcementPreference.findUnique({
            where: {
              dojoId_userId: {
                dojoId: row.announcement.dojoId,
                userId: row.userId,
              },
            },
          });
          const [recipient, active, sender] = await Promise.all([
            this.prisma.user.findUnique({
              where: { id: row.userId },
              select: { email: true, emailVerifiedAt: true, accessMode: true },
            }),
            this.prisma.schoolAnnouncement.findFirst({
              where: { id: row.announcementId, active: true },
            }),
            this.prisma.dojoMembership.findUnique({
              where: {
                userId_dojoId: {
                  userId: row.requestedById,
                  dojoId: row.announcement.dojoId,
                },
              },
            }),
          ]);
          if (
            recipient &&
            active &&
            sender?.role === 'PROFESSOR' &&
            !isDemoEmail(recipient.email) &&
            (await this.eligible(row.announcement.dojoId, row.userId))
          ) {
            if (
              row.channel === 'EMAIL' &&
              p?.emailOn &&
              recipient.emailVerifiedAt &&
              !isManagedEmail(recipient.email) &&
              recipient.accessMode !== 'MANAGED'
            ) {
              const text = `Tienes un comunicado de tu escuela en Dojirapp. Entra a tu cuenta para revisarlo y confirmar su lectura.\n${appPublicUrl()}/login`;
              status = (await this.mail.send(
                {
                  to: recipient.email,
                  subject: 'Comunicado de tu escuela en Dojirapp',
                  text,
                  html: '<p>Tienes un comunicado de tu escuela en Dojirapp. Entra a tu cuenta para revisarlo y confirmar su lectura.</p>',
                },
                `announcement/${row.id}`,
              ))
                ? 'SENT'
                : 'FAILED';
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
            if (row.channel === 'PUSH' && p?.pushOn)
              status = (await this.push.notifySchoolAnnouncement(
                row.userId,
                `announcement:${row.id}`,
              ))
                ? 'SENT'
                : 'SKIPPED';
          }
        } catch {
          status = 'FAILED';
        }
        await this.prisma.announcementDispatch.update({
          where: { id: row.id },
          data: { status },
        });
      }
    } finally {
      this.running = false;
    }
  }
}
