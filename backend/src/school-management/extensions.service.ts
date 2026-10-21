import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { Prisma } from '@prisma/client';
import { RequirementDto, TemplateDto, TrialOffersDto } from './management.dto';
@Injectable()
export class ExtensionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
  ) {}
  private async lock(
    tx: Prisma.TransactionClient,
    dojoId: string,
    userId: string,
    professor = false,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${userId} FOR SHARE`;
    const m = await tx.dojoMembership.findUnique({
      where: { userId_dojoId: { userId, dojoId } },
    });
    if (
      !m ||
      !(professor ? ['PROFESSOR'] : ['PROFESSOR', 'INSTRUCTOR']).includes(
        m.role,
      )
    )
      throw new ForbiddenException('Tu acceso a la escuela cambió');
  }
  private audit(
    tx: Prisma.TransactionClient,
    dojoId: string,
    actorId: string,
    entity: string,
    entityId: string,
    action: string,
  ) {
    return tx.auditEvent.create({
      data: { dojoId, actorId, entity, entityId, action, summary: action },
    });
  }
  async requirements(dojoId: string, userId: string) {
    await this.authz.assertProfessorInDojo(userId, dojoId);
    return this.prisma.enrollmentRequirement.findMany({
      where: { dojoId, archivedAt: null },
      orderBy: { createdAt: 'asc' },
    });
  }
  async addRequirement(dojoId: string, userId: string, b: RequirementDto) {
    if (b.title.trim().length < 3)
      throw new BadRequestException('Completa el nombre del documento');
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, userId, true);
      const all = await tx.enrollmentRequirement.findMany({
        where: { dojoId },
      });
      if (all.length >= 100 || all.filter((r) => !r.archivedAt).length >= 5)
        throw new ConflictException(
          'Puedes mantener cinco requisitos activos. Archiva uno para reemplazarlo.',
        );
      if (
        all.some(
          (r) =>
            !r.archivedAt &&
            r.title.toLocaleLowerCase('es') ===
              b.title.trim().toLocaleLowerCase('es'),
        )
      )
        throw new ConflictException('Ya existe ese requisito');
      const row = await tx.enrollmentRequirement.create({
        data: {
          dojoId,
          title: b.title.trim(),
          required: b.required,
          expiryRequired: b.expiryRequired,
          forStudents: b.forStudents ?? false,
        },
      });
      if (b.required)
        await tx.enrollmentRequest.updateMany({
          where: { dojoId, status: 'PENDING_REVIEW', reviewStage: 'READY' },
          data: { reviewStage: 'DOCUMENTS', stageUpdatedAt: new Date() },
        });
      await this.audit(
        tx,
        dojoId,
        userId,
        'EnrollmentRequirement',
        row.id,
        'REQUIREMENT_CREATED',
      );
      return row;
    });
  }
  async archiveRequirement(dojoId: string, userId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, userId, true);
      if (
        !(
          await tx.enrollmentRequirement.updateMany({
            where: { id, dojoId, archivedAt: null },
            data: { archivedAt: new Date() },
          })
        ).count
      )
        throw new NotFoundException();
      await this.audit(
        tx,
        dojoId,
        userId,
        'EnrollmentRequirement',
        id,
        'REQUIREMENT_ARCHIVED',
      );
      return { ok: true };
    });
  }
  async offers(dojoId: string, userId: string) {
    await this.authz.assertProfessorInDojo(userId, dojoId);
    return this.prisma.trialOffer.findMany({
      where: { dojoId },
      select: { slotId: true },
    });
  }
  async saveOffers(dojoId: string, userId: string, b: TrialOffersDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, userId, true);
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${dojoId} ORDER BY "id" FOR UPDATE`;
      if (
        (await tx.classSlot.count({
          where: { dojoId, id: { in: b.slotIds }, archivedAt: null },
        })) !== b.slotIds.length
      )
        throw new ConflictException('Una clase ya no está disponible');
      await tx.trialOffer.deleteMany({ where: { dojoId } });
      if (b.slotIds.length)
        await tx.trialOffer.createMany({
          data: b.slotIds.map((slotId) => ({ dojoId, slotId })),
        });
      await this.audit(
        tx,
        dojoId,
        userId,
        'Dojo',
        dojoId,
        'TRIAL_OFFERS_UPDATED',
      );
      return { ok: true };
    });
  }
  async templates(dojoId: string, userId: string) {
    await this.authz.assertInstructorInDojo(userId, dojoId);
    return this.prisma.cycleTemplate.findMany({
      where: { dojoId, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  async saveTemplate(
    dojoId: string,
    userId: string,
    cycleId: string,
    b: TemplateDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, userId);
      if (b.title.trim().length < 3)
        throw new BadRequestException('Completa el nombre de la plantilla');
      if (
        (await tx.cycleTemplate.count({
          where: { dojoId, archivedAt: null },
        })) >= 100
      )
        throw new ConflictException(
          'Archiva una plantilla antes de crear otra',
        );
      const cycle = await tx.trainingCycle.findFirst({
        where: { id: cycleId, dojoId },
        include: { sessions: { orderBy: { date: 'asc' } } },
      });
      if (!cycle || !cycle.sessions.length || cycle.sessions.length > 26)
        throw new NotFoundException('Ciclo no disponible');
      const ids = [
        ...new Set(cycle.sessions.flatMap((s) => (s.planId ? [s.planId] : []))),
      ];
      if (
        (await tx.lessonPlan.count({
          where: { dojoId, id: { in: ids }, archivedAt: null },
        })) !== ids.length
      )
        throw new ConflictException(
          'El ciclo usa un plan archivado. Ajusta sus sesiones antes de crear la plantilla.',
        );
      const row = await tx.cycleTemplate.create({
        data: {
          dojoId,
          title: b.title.trim(),
          audience: b.audience.trim(),
          objective: cycle.objective,
          weeks: cycle.sessions.map((s) => ({
            focus: s.focus,
            ...(s.planId ? { planId: s.planId } : {}),
          })),
        },
      });
      await this.audit(
        tx,
        dojoId,
        userId,
        'CycleTemplate',
        row.id,
        'TEMPLATE_CREATED',
      );
      return { id: row.id };
    });
  }
  async archiveTemplate(dojoId: string, userId: string, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, dojoId, userId);
      if (
        !(
          await tx.cycleTemplate.updateMany({
            where: { id, dojoId, archivedAt: null },
            data: { archivedAt: new Date() },
          })
        ).count
      )
        throw new NotFoundException();
      await this.audit(
        tx,
        dojoId,
        userId,
        'CycleTemplate',
        id,
        'TEMPLATE_ARCHIVED',
      );
      return { ok: true };
    });
  }
}
