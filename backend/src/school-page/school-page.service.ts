import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DojoRole, TrialStatus } from '@prisma/client';
import { subDays } from 'date-fns';
import { DEMO_DOJO_SLUG, isDemoEmail } from '../demo/demo.catalog';
import { MailService } from '../mail/mail.service';
import { trialRequestEmail } from '../mail/mail.templates';
import { PrismaService } from '../prisma/prisma.service';
import { uniqueDojoSlug } from '../common/slug';
import { SchoolPageDto, TrialRequestDto } from './dto/school-page.dto';
import {
  instagramHandle,
  metaTags,
  shareDescription,
  SITE_URL,
  slotLabel,
  whatsappNumber,
} from './school-page.util';

export const TRIAL_RETENTION_DAYS = 180;
const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;
const FIRST_SWEEP_DELAY_MS = 5 * 60 * 1000;

const PAGE_SELECT = {
  id: true,
  name: true,
  slug: true,
  pageEnabled: true,
  pageAbout: true,
  pageAddress: true,
  pageCity: true,
  pageWhatsapp: true,
  pageEmail: true,
  pageInstagram: true,
  trialOpen: true,
  enrollmentOpen: true,
  style: { select: { name: true } },
  organization: { select: { name: true } },
} as const;

@Injectable()
export class SchoolPageService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchoolPageService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    const first = setTimeout(() => void this.sweep(), FIRST_SWEEP_DELAY_MS);
    const every = setInterval(() => void this.sweep(), SWEEP_EVERY_MS);
    first.unref();
    every.unref();
    this.timers.push(first, every);
  }

  onModuleDestroy() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  async sweep(now = new Date()) {
    try {
      const { count } = await this.prisma.trialRequest.deleteMany({
        where: { createdAt: { lt: subDays(now, TRIAL_RETENTION_DAYS) } },
      });
      if (count)
        this.logger.log(
          `Solicitudes de clase de prueba borradas por antigüedad: ${count}`,
        );
    } catch (err) {
      this.logger.warn(
        `Limpieza de solicitudes falló: ${(err as Error).message}`,
      );
    }
  }

  private async publishedDojo(slug: string) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { slug },
      select: PAGE_SELECT,
    });
    if (!dojo?.pageEnabled)
      throw new NotFoundException('Esta escuela no tiene página pública.');
    return dojo;
  }

  private slots(dojoId: string) {
    return this.prisma.classSlot.findMany({
      where: { dojoId, archivedAt: null },
      orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
      select: {
        id: true,
        weekday: true,
        startTime: true,
        endTime: true,
        name: true,
      },
    });
  }

  async publicView(slug: string) {
    const dojo = await this.publishedDojo(slug);
    const slots = await this.slots(dojo.id);
    return {
      slug: dojo.slug,
      name: dojo.name,
      style: dojo.style.name,
      organization: dojo.organization?.name ?? null,
      about: dojo.pageAbout,
      address: dojo.pageAddress,
      city: dojo.pageCity,
      whatsapp: whatsappNumber(dojo.pageWhatsapp),
      email: dojo.pageEmail,
      instagram: instagramHandle(dojo.pageInstagram),
      enrollmentOpen: dojo.enrollmentOpen,
      trialOpen: dojo.trialOpen,
      demo: dojo.slug === DEMO_DOJO_SLUG,
      slots: slots.map((s) => ({ ...s, label: slotLabel(s) })),
    };
  }

  /** Always answers: an unknown or hidden school gets generic, non-indexable tags. */
  async metaHtml(slug: string) {
    const dojo = await this.prisma.dojo
      .findUnique({ where: { slug }, select: PAGE_SELECT })
      .catch(() => null);
    if (!dojo?.pageEnabled) {
      return metaTags({
        title: 'Escuela · Dojirapp',
        description:
          'Lista, asistencia, examen, familias y mensualidades para escuelas de artes marciales.',
        url: `${SITE_URL}/e/${encodeURIComponent(slug)}`,
        index: false,
      });
    }
    const where = dojo.pageCity ? ` en ${dojo.pageCity}` : '';
    return metaTags({
      title: `${dojo.name} · ${dojo.style.name}${where}`,
      description: shareDescription({ ...dojo, styleName: dojo.style.name }),
      url: `${SITE_URL}/e/${dojo.slug}`,
      index: dojo.slug !== DEMO_DOJO_SLUG,
    });
  }

  async requestTrial(slug: string, dto: TrialRequestDto) {
    const dojo = await this.publishedDojo(slug);
    if (dto.website) return { ok: true };
    if (!dojo.trialOpen)
      throw new BadRequestException(
        'Esta escuela no está recibiendo solicitudes por ahora.',
      );
    if (dojo.slug === DEMO_DOJO_SLUG) {
      throw new BadRequestException(
        'Esta es una escuela de ejemplo: la solicitud no se envía.',
      );
    }
    if (!dto.email && !dto.phone) {
      throw new BadRequestException(
        'Deja un correo o un teléfono para que la escuela te responda.',
      );
    }
    const slot = dto.slotId
      ? await this.prisma.classSlot.findFirst({
          where: { id: dto.slotId, dojoId: dojo.id, archivedAt: null },
        })
      : null;

    const request = await this.prisma.trialRequest.create({
      data: {
        dojoId: dojo.id,
        name: dto.name,
        email: dto.email?.toLowerCase() ?? null,
        phone: dto.phone ?? null,
        forChild: dto.forChild,
        age: dto.age ?? null,
        slotLabel: slot ? slotLabel(slot) : null,
        message: dto.message ?? null,
      },
    });
    void this.notifyStaff(dojo.id, dojo.name, request).catch((err) =>
      this.logger.warn(
        `Aviso de clase de prueba falló: ${(err as Error).message}`,
      ),
    );
    return { ok: true };
  }

  private async notifyStaff(
    dojoId: string,
    dojoName: string,
    request: {
      name: string;
      forChild: boolean;
      age: number | null;
      slotLabel: string | null;
    },
  ) {
    const professors = await this.prisma.dojoMembership.findMany({
      where: { dojoId, role: DojoRole.PROFESSOR },
      select: { user: { select: { email: true, name: true } } },
    });
    const link = `${SITE_URL}/dojos/${dojoId}/pagina`;
    for (const { user } of professors) {
      if (isDemoEmail(user.email)) continue;
      await this.mail.send(
        trialRequestEmail({
          to: user.email,
          name: user.name,
          schoolName: dojoName,
          link,
          request,
        }),
      );
    }
  }

  async settings(dojoId: string) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: PAGE_SELECT,
    });
    if (!dojo) throw new NotFoundException('Escuela no encontrada');
    const newTrials = await this.prisma.trialRequest.count({
      where: { dojoId, status: TrialStatus.NEW },
    });
    return {
      name: dojo.name,
      slug: dojo.slug,
      url: dojo.slug ? `${SITE_URL}/e/${dojo.slug}` : null,
      enabled: dojo.pageEnabled,
      trialOpen: dojo.trialOpen,
      about: dojo.pageAbout,
      address: dojo.pageAddress,
      city: dojo.pageCity,
      whatsapp: dojo.pageWhatsapp,
      email: dojo.pageEmail,
      instagram: dojo.pageInstagram,
      newTrials,
    };
  }

  async updateSettings(dojoId: string, dto: SchoolPageDto) {
    const dojo = await this.prisma.dojo.findUnique({
      where: { id: dojoId },
      select: { slug: true, name: true },
    });
    if (!dojo) throw new NotFoundException('Escuela no encontrada');
    const slug =
      dto.enabled && !dojo.slug
        ? await uniqueDojoSlug(this.prisma, dojo.name)
        : undefined;
    if (dto.instagram && !instagramHandle(dto.instagram)) {
      throw new BadRequestException(
        'Escribe la cuenta de Instagram como @tuescuela.',
      );
    }
    await this.prisma.dojo.update({
      where: { id: dojoId },
      data: {
        ...(slug ? { slug } : {}),
        pageEnabled: dto.enabled,
        trialOpen: dto.trialOpen,
        pageAbout: dto.about ?? null,
        pageAddress: dto.address ?? null,
        pageCity: dto.city ?? null,
        pageWhatsapp: dto.whatsapp ?? null,
        pageEmail: dto.email?.toLowerCase() ?? null,
        pageInstagram: dto.instagram ? instagramHandle(dto.instagram) : null,
      },
    });
    return this.settings(dojoId);
  }

  listTrials(dojoId: string) {
    return this.prisma.trialRequest.findMany({
      where: { dojoId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  async updateTrial(dojoId: string, id: string, status: TrialStatus) {
    const { count } = await this.prisma.trialRequest.updateMany({
      where: { id, dojoId },
      data: { status },
    });
    if (!count) throw new NotFoundException('Solicitud no encontrada');
    return this.prisma.trialRequest.findUnique({ where: { id } });
  }

  async removeTrial(dojoId: string, id: string) {
    const { count } = await this.prisma.trialRequest.deleteMany({
      where: { id, dojoId },
    });
    if (!count) throw new NotFoundException('Solicitud no encontrada');
    return { ok: true };
  }
}
