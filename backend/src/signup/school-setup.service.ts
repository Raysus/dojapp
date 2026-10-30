import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DojoRole, Prisma } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { chileMonth, nextMonth } from '../fees/fees.util';
import { PrismaService } from '../prisma/prisma.service';
import {
  SetupClassDto,
  SetupDetailsDto,
  SetupFeesDto,
  SetupStudentsDto,
} from './school-setup.dto';

@Injectable()
export class SchoolSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}

  private async authorize(userId: string, dojoId: string) {
    await this.authz.assertUserInDojo(userId, dojoId, [DojoRole.PROFESSOR]);
  }

  async status(userId: string, dojoId: string) {
    await this.authorize(userId, dojoId);
    const [dojo, progress, classes, plan, students, user] = await Promise.all([
      this.prisma.dojo.findUnique({
        where: { id: dojoId },
        select: {
          name: true,
          style: { select: { name: true, art: true } },
          pageAddress: true,
          pageCity: true,
          pageEmail: true,
          pageWhatsapp: true,
          pageEnabled: true,
          enrollmentOpen: true,
        },
      }),
      this.prisma.schoolSetupProgress.findUnique({ where: { dojoId } }),
      this.prisma.classSlot.findMany({
        where: { dojoId, archivedAt: null },
        orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
        select: {
          id: true,
          name: true,
          weekday: true,
          startTime: true,
          endTime: true,
          capacity: true,
        },
      }),
      this.prisma.feePlan.findFirst({
        where: { dojoId, isDefault: true },
        select: { name: true, amountCents: true },
      }),
      this.prisma.dojoMembership.count({
        where: { dojoId, role: DojoRole.STUDENT },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true, emailVerifiedAt: true },
      }),
    ]);
    if (!dojo || !user)
      throw new NotFoundException('La escuela no está disponible.');
    const ready =
      !!progress?.detailsReviewed &&
      classes.length > 0 &&
      !!plan &&
      !!progress.studentApproach;
    return {
      version: progress?.version ?? 0,
      step: progress?.step ?? 1,
      detailsReviewed: progress?.detailsReviewed ?? false,
      studentApproach: progress?.studentApproach ?? null,
      completedAt: progress?.completedAt?.toISOString() ?? null,
      ready,
      school: {
        name: dojo.name,
        style: dojo.style.name,
        art: dojo.style.art,
        address: dojo.pageAddress,
        city: dojo.pageCity,
        email: dojo.pageEmail,
        whatsapp: dojo.pageWhatsapp,
      },
      responsible: {
        name: user.name,
        email: user.email,
        verified: !!user.emailVerifiedAt,
      },
      classes,
      plan,
      students,
      pageEnabled: dojo.pageEnabled,
      enrollmentOpen: dojo.enrollmentOpen,
    };
  }

  // The school lock serializes setup writes across browsers/devices. The version
  // check also makes a retry after a lost response safe: it cannot create twice.
  private async mutate(
    userId: string,
    dojoId: string,
    version: number,
    action: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    await this.authorize(userId, dojoId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id" = ${dojoId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId" = ${dojoId} AND "userId" = ${userId} FOR SHARE`;
      const membership = await tx.dojoMembership.findUnique({
        where: { userId_dojoId: { userId, dojoId } },
        select: { role: true },
      });
      if (membership?.role !== DojoRole.PROFESSOR)
        throw new ForbiddenException(
          'No tienes permisos para configurar esta escuela.',
        );
      const progress = await tx.schoolSetupProgress.upsert({
        where: { dojoId },
        create: { dojoId },
        update: {},
      });
      if (progress.version !== version)
        throw new ConflictException(
          'La configuración cambió. Actualiza para revisar los datos guardados antes de continuar.',
        );
      await action(tx);
      await tx.schoolSetupProgress.update({
        where: { dojoId },
        data: { version: { increment: 1 } },
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId: userId,
          action: 'SCHOOL_SETUP_UPDATED',
          entity: 'SchoolSetupProgress',
          entityId: dojoId,
          summary: 'Configuración inicial actualizada',
        },
      });
    });
    return this.status(userId, dojoId);
  }

  details(userId: string, dojoId: string, dto: SetupDetailsDto) {
    return this.mutate(userId, dojoId, dto.version, async (tx) => {
      await tx.dojo.update({
        where: { id: dojoId },
        data: {
          ...(dto.address !== undefined ? { pageAddress: dto.address } : {}),
          ...(dto.city !== undefined ? { pageCity: dto.city } : {}),
          ...(dto.email !== undefined ? { pageEmail: dto.email } : {}),
          ...(dto.whatsapp !== undefined ? { pageWhatsapp: dto.whatsapp } : {}),
        },
      });
      await tx.schoolSetupProgress.update({
        where: { dojoId },
        data: { detailsReviewed: true, step: 2 },
      });
    });
  }

  addClass(userId: string, dojoId: string, dto: SetupClassDto) {
    const name = dto.name.trim();
    if (!name || (dto.endTime && dto.endTime <= dto.startTime))
      throw new BadRequestException(
        'Revisa el nombre y el horario de la clase.',
      );
    return this.mutate(userId, dojoId, dto.version, async (tx) => {
      await tx.classSlot.create({
        data: {
          dojoId,
          name,
          weekday: dto.weekday,
          startTime: dto.startTime,
          endTime: dto.endTime || null,
          capacity: dto.capacity ?? null,
          rosterConfigured: true,
        },
      });
      await tx.schoolSetupProgress.update({
        where: { dojoId },
        data: { step: 2 },
      });
    });
  }

  fees(userId: string, dojoId: string, dto: SetupFeesDto) {
    return this.mutate(userId, dojoId, dto.version, async (tx) => {
      // Established schools manage prices in Mensualidades: never replace an
      // existing default, agreement, mandate or debt from the onboarding wizard.
      if (await tx.feePlan.findFirst({ where: { dojoId, isDefault: true } }))
        throw new ConflictException(
          'Ya existe una mensualidad. Puedes revisarla en Mensualidades y continuar.',
        );
      await tx.feePlan.create({
        data: {
          dojoId,
          name:
            dto.amountCents === 0 ? 'Sin mensualidad' : 'Mensualidad general',
          amountCents: dto.amountCents,
          isDefault: true,
        },
      });
      await tx.dojo.update({
        where: { id: dojoId },
        data: {
          feeDueDay: dto.dueDay,
          feeAutoDues: false,
          feeDuesFrom: nextMonth(chileMonth()),
        },
      });
      await tx.schoolSetupProgress.update({
        where: { dojoId },
        data: { step: 4 },
      });
    });
  }

  students(userId: string, dojoId: string, dto: SetupStudentsDto) {
    return this.mutate(userId, dojoId, dto.version, async (tx) => {
      await tx.schoolSetupProgress.update({
        where: { dojoId },
        data: { studentApproach: dto.approach, step: 5 },
      });
    });
  }

  step(userId: string, dojoId: string, version: number, step: number) {
    return this.mutate(userId, dojoId, version, async (tx) => {
      await tx.schoolSetupProgress.update({
        where: { dojoId },
        data: { step },
      });
    });
  }

  complete(userId: string, dojoId: string, version: number) {
    return this.mutate(userId, dojoId, version, async (tx) => {
      const [progress, classes, plan] = await Promise.all([
        tx.schoolSetupProgress.findUniqueOrThrow({ where: { dojoId } }),
        tx.classSlot.count({ where: { dojoId, archivedAt: null } }),
        tx.feePlan.count({ where: { dojoId, isDefault: true } }),
      ]);
      if (
        !progress.detailsReviewed ||
        !progress.studentApproach ||
        !classes ||
        !plan
      )
        throw new BadRequestException(
          'Completa los datos, el horario, la modalidad de cobro y la incorporación de alumnos.',
        );
      await tx.schoolSetupProgress.update({
        where: { dojoId },
        data: { completedAt: progress.completedAt ?? new Date(), step: 5 },
      });
    });
  }
}
