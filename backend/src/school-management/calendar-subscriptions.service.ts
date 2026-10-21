import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { randomBytes, createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { GuardiansService } from '../guardians/guardians.service';
import { appPublicUrl } from '../mail/mail.templates';
import { agendaCalendar, groupAgenda } from './calendar-format';
const digest = (raw: string) => createHash('sha256').update(raw).digest('hex');
@Injectable()
export class CalendarSubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly guardians: GuardiansService,
  ) {}
  async list(userId: string) {
    return this.prisma.calendarSubscription.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }
  async create(userId: string) {
    const agenda = await this.guardians.agenda(userId);
    if (!agenda.children?.length)
      throw new BadRequestException(
        'Necesitas un vínculo vigente como apoderado para suscribir la agenda familiar',
      );
    const raw = randomBytes(32).toString('base64url');
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`;
      await tx.calendarSubscription.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return tx.calendarSubscription.create({
        data: {
          userId,
          tokenHash: digest(raw),
          expiresAt: new Date(Date.now() + 365 * 86400000),
        },
        select: { id: true, expiresAt: true },
      });
    });
    return {
      ...row,
      url: `${appPublicUrl()}/api/public/calendar.ics?token=${raw}`,
    };
  }
  async revoke(userId: string, id: string) {
    await this.prisma.calendarSubscription.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }
  async feed(raw: string) {
    if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(raw))
      throw new NotFoundException('Calendario no disponible');
    const token = await this.prisma.calendarSubscription.findUnique({
      where: { tokenHash: digest(raw) },
    });
    if (!token || token.revokedAt || token.expiresAt < new Date())
      throw new NotFoundException('Calendario no disponible');
    const agenda = await this.guardians.agenda(token.userId);
    const current = await this.prisma.calendarSubscription.findUnique({
      where: { id: token.id },
    });
    if (!current || current.revokedAt || current.expiresAt < new Date())
      throw new NotFoundException('Calendario no disponible');
    return agendaCalendar(groupAgenda(agenda.items)).text;
  }
}
