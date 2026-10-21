import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isMinor, participationState } from '../authorization/student-access';
import { GradeRulesService } from '../grade-rules/grade-rules.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  GoalDto,
  GoalReviewDto,
  PickupDto,
  ReadinessDto,
  VoidCollectionDto,
} from './student-development.dto';
const CHECKS = ['BASICS', 'FORMS', 'APPLICATION', 'CONDUCT'];
@Injectable()
export class StudentDevelopmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly grades: GradeRulesService,
  ) {}
  private async access(
    dojoId: string,
    studentId: string,
    actorId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const student = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: studentId, dojoId: dojoId } },
    });
    if (student?.role !== 'STUDENT')
      throw new ForbiddenException(
        'El alumno no pertenece actorId esta escuela',
      );
    const member = await db.dojoMembership.findUnique({
      where: { userId_dojoId: { userId: actorId, dojoId: dojoId } },
    });
    if (member?.role === 'PROFESSOR' || member?.role === 'INSTRUCTOR')
      return {
        staff: true,
        professor: member.role === 'PROFESSOR',
        guardian: await this.issuerValid(db, dojoId, studentId, actorId),
      };
    if (actorId === studentId)
      return { staff: false, professor: false, guardian: false };
    if (!(await this.issuerValid(db, dojoId, studentId, actorId)))
      throw new ForbiddenException('No tienes acceso actorId este alumno');
    return { staff: false, professor: false, guardian: true };
  }
  private async locked(
    tx: Prisma.TransactionClient,
    dojoId: string,
    studentId: string,
    actorId: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId" IN (${studentId},${actorId}) ORDER BY "id" FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "GuardianLink" WHERE "dojoId"=${dojoId} AND "studentId"=${studentId} ORDER BY "id" FOR UPDATE`;
    return this.access(dojoId, studentId, actorId, tx);
  }
  private date(value: string) {
    const date = new Date(value),
      today = nowInChile().date;
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value ||
      value < today ||
      date.getTime() > new Date(today).getTime() + 366 * 86400000
    )
      throw new BadRequestException(
        'Elige una fecha válida desde hoy y dentro de un año',
      );
    return date;
  }
  private text(value: string, min: number) {
    const v = value.trim();
    if (v.length < min)
      throw new BadRequestException('Completa el texto solicitado');
    return v;
  }
  private audit(
    tx: Prisma.TransactionClient,
    dojoId: string,
    studentId: string,
    actorId: string,
    action: string,
    entity: string,
    id: string,
  ) {
    return tx.auditEvent.create({
      data: {
        dojoId: dojoId,
        actorId: actorId,
        entity,
        entityId: id,
        action,
        summary: `Alumno ${studentId}. ${action}.`,
      },
    });
  }
  private async minor(
    studentId: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const u = await db.user.findUniqueOrThrow({
      where: { id: studentId },
      select: { birthDate: true },
    });
    return Boolean(u.birthDate && isMinor(u.birthDate));
  }
  private async issuerValid(
    db: Prisma.TransactionClient,
    dojoId: string,
    studentId: string,
    actorId: string,
    linkId?: string,
  ) {
    const link = await db.guardianLink.findUnique({
      where: {
        guardianId_studentId_dojoId: {
          guardianId: actorId,
          studentId: studentId,
          dojoId: dojoId,
        },
      },
      include: { guardian: { select: { birthDate: true } } },
    });
    return Boolean(
      link &&
      (!linkId || link.id === linkId) &&
      !isMinor(link.guardian.birthDate),
    );
  }
  async pickups(dojoId: string, studentId: string, actorId: string) {
    const access = await this.access(dojoId, studentId, actorId);
    if (!access.staff && !access.guardian)
      throw new ForbiddenException(
        'Los retiros solo son visibles para instructores y apoderados',
      );
    const minor = await this.minor(studentId),
      today = nowInChile().date;
    const rows = await this.prisma.pickupAuthorization.findMany({
      where: { dojoId: dojoId, studentId: studentId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { collections: { orderBy: { collectedAt: 'desc' }, take: 20 } },
    });
    const userIds = [
      ...new Set(
        rows.flatMap((r) => [
          r.createdById,
          ...r.collections.flatMap((c) => [
            c.recordedById,
            ...(c.voidedById ? [c.voidedById] : []),
          ]),
        ]),
      ),
    ];
    const names = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
      ).map((u) => [u.id, u.name]),
    );
    const issuers = await this.prisma.guardianLink.findMany({
      where: { dojoId: dojoId, studentId: studentId },
      include: { guardian: { select: { birthDate: true } } },
    });
    const items = await Promise.all(
      rows.map(async (r) => ({
        ...r,
        authorizedBy: names.get(r.createdById) ?? 'Apoderado',
        collections: r.collections.map((c) => ({
          ...c,
          recordedBy: names.get(c.recordedById) ?? 'Instructor',
          voidedBy: c.voidedById
            ? (names.get(c.voidedById) ?? 'Instructor')
            : null,
        })),
        validUntil: r.validUntil.toISOString().slice(0, 10),
        valid:
          minor &&
          !r.revokedAt &&
          r.validUntil.toISOString().slice(0, 10) >= today &&
          issuers.some(
            (link) =>
              link.id === r.guardianLinkId &&
              link.guardianId === r.createdById &&
              !isMinor(link.guardian.birthDate),
          ),
        canRevoke:
          !r.revokedAt && (access.professor || actorId === r.createdById),
      })),
    );
    await this.access(dojoId, studentId, actorId);
    return {
      minor,
      canCreate: minor && access.guardian,
      canCollect: minor && access.staff,
      items,
    };
  }
  async addPickup(
    dojoId: string,
    studentId: string,
    actorId: string,
    dto: PickupDto,
  ) {
    const validUntil = this.date(dto.validUntil),
      name = this.text(dto.name, 3),
      relationship = this.text(dto.relationship, 2);
    return this.prisma.$transaction(async (tx) => {
      const access = await this.locked(tx, dojoId, studentId, actorId);
      if (!access.guardian || !(await this.minor(studentId, tx)))
        throw new ForbiddenException(
          'Solo un apoderado vinculado puede autorizar retiros de un menor con fecha de nacimiento registrada',
        );
      if (
        (await tx.pickupAuthorization.count({
          where: {
            dojoId: dojoId,
            studentId: studentId,
            revokedAt: null,
            validUntil: { gte: new Date(nowInChile().date) },
          },
        })) >= 20
      )
        throw new BadRequestException(
          'Revoca autorizaciones antiguas antes de agregar otra',
        );
      const link = await tx.guardianLink.findUniqueOrThrow({
        where: {
          guardianId_studentId_dojoId: {
            guardianId: actorId,
            studentId: studentId,
            dojoId: dojoId,
          },
        },
      });
      const row = await tx.pickupAuthorization.create({
        data: {
          dojoId: dojoId,
          studentId: studentId,
          createdById: actorId,
          guardianLinkId: link.id,
          name,
          relationship,
          validUntil,
        },
      });
      await this.audit(
        tx,
        dojoId,
        studentId,
        actorId,
        'PICKUP_AUTHORIZED',
        'PickupAuthorization',
        row.id,
      );
      return { id: row.id };
    });
  }
  async revokePickup(
    dojoId: string,
    studentId: string,
    actorId: string,
    id: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const access = await this.locked(tx, dojoId, studentId, actorId);
      const row = await tx.pickupAuthorization.findFirst({
        where: { id, dojoId: dojoId, studentId: studentId },
      });
      if (!row) throw new NotFoundException('Autorización no encontrada');
      if (
        !access.professor &&
        !(access.guardian && row.createdById === actorId)
      )
        throw new ForbiddenException(
          'Solo quien autorizó o el profesor puede revocarla',
        );
      if (!row.revokedAt) {
        await tx.pickupAuthorization.update({
          where: { id },
          data: { revokedAt: new Date() },
        });
        await this.audit(
          tx,
          dojoId,
          studentId,
          actorId,
          'PICKUP_REVOKED',
          'PickupAuthorization',
          id,
        );
      }
      return { ok: true };
    });
  }
  async collect(
    dojoId: string,
    studentId: string,
    actorId: string,
    id: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const access = await this.locked(tx, dojoId, studentId, actorId);
      if (!access.staff)
        throw new ForbiddenException('Solo el instructor registra el retiro');
      const row = await tx.pickupAuthorization.findFirst({
        where: { id, dojoId: dojoId, studentId: studentId },
      });
      if (
        !row ||
        row.revokedAt ||
        row.validUntil.toISOString().slice(0, 10) < nowInChile().date ||
        !(await this.minor(studentId, tx)) ||
        !(await this.issuerValid(
          tx,
          dojoId,
          studentId,
          row.createdById,
          row.guardianLinkId,
        ))
      )
        throw new ConflictException(
          'La autorización ya no está vigente. Consulta al apoderado.',
        );
      const today = nowInChile().date;
      const recent = await tx.pickupCollection.findMany({
        where: {
          authorization: { dojoId: dojoId, studentId: studentId },
          collectedAt: { gte: new Date(new Date(today).getTime() - 86400000) },
        },
        orderBy: { collectedAt: 'desc' },
        take: 10,
      });
      if (
        recent.some(
          (r) => !r.voidedAt && Date.now() - r.collectedAt.getTime() < 120000,
        )
      )
        throw new ConflictException(
          'Ya hay un retiro registrado hace menos de dos minutos. Revisa el historial.',
        );
      const collection = await tx.pickupCollection.create({
        data: { authorizationId: id, recordedById: actorId },
      });
      await this.audit(
        tx,
        dojoId,
        studentId,
        actorId,
        'PICKUP_COLLECTED',
        'PickupCollection',
        collection.id,
      );
      return { ok: true };
    });
  }
  async voidCollection(
    dojoId: string,
    studentId: string,
    actorId: string,
    id: string,
    dto: VoidCollectionDto,
  ) {
    const reason = this.text(dto.reason, 5);
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.locked(tx, dojoId, studentId, actorId)).staff)
        throw new ForbiddenException(
          'Solo instructores pueden corregir un retiro',
        );
      const row = await tx.pickupCollection.findFirst({
        where: { id, authorization: { dojoId: dojoId, studentId: studentId } },
      });
      if (!row) throw new NotFoundException('Retiro no encontrado');
      if (!row.voidedAt) {
        await tx.pickupCollection.update({
          where: { id },
          data: {
            voidedAt: new Date(),
            voidedById: actorId,
            voidReason: reason,
          },
        });
        await this.audit(
          tx,
          dojoId,
          studentId,
          actorId,
          'PICKUP_COLLECTION_VOIDED',
          'PickupCollection',
          id,
        );
      }
      return { ok: true };
    });
  }
  async goals(dojoId: string, studentId: string, actorId: string) {
    const access = await this.access(dojoId, studentId, actorId);
    const items = await this.prisma.learningGoal.findMany({
      where: { dojoId: dojoId, studentId: studentId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { reviews: { orderBy: { createdAt: 'desc' }, take: 30 } },
    });
    await this.access(dojoId, studentId, actorId);
    return { canEdit: access.staff, items };
  }
  async addGoal(
    dojoId: string,
    studentId: string,
    actorId: string,
    dto: GoalDto,
  ) {
    const title = this.text(dto.title, 3),
      description = this.text(dto.description, 5),
      dueDate = dto.dueDate ? this.date(dto.dueDate) : null;
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.locked(tx, dojoId, studentId, actorId)).staff)
        throw new ForbiddenException(
          'Solo instructores pueden definir objetivos',
        );
      if (
        (await tx.learningGoal.count({
          where: { dojoId: dojoId, studentId: studentId, status: 'ACTIVE' },
        })) >= 20
      )
        throw new BadRequestException(
          'Completa o pausa un objetivo antes de agregar otro',
        );
      const row = await tx.learningGoal.create({
        data: {
          dojoId: dojoId,
          studentId: studentId,
          title,
          description,
          dueDate,
          reviews: {
            create: { actorId: actorId, note: description, status: 'ACTIVE' },
          },
        },
      });
      await this.audit(
        tx,
        dojoId,
        studentId,
        actorId,
        'GOAL_CREATED',
        'LearningGoal',
        row.id,
      );
      return { id: row.id };
    });
  }
  async reviewGoal(
    dojoId: string,
    studentId: string,
    actorId: string,
    id: string,
    dto: GoalReviewDto,
  ) {
    const note = this.text(dto.note, 3);
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.locked(tx, dojoId, studentId, actorId)).staff)
        throw new ForbiddenException(
          'Solo instructores pueden revisar objetivos',
        );
      const row = await tx.learningGoal.findFirst({
        where: { id, dojoId: dojoId, studentId: studentId },
      });
      if (!row) throw new NotFoundException('Objetivo no encontrado');
      if (row.updatedAt.toISOString() !== dto.expectedUpdatedAt)
        throw new ConflictException(
          'Otro instructor actualizó este objetivo. Recarga para ver los cambios.',
        );
      await tx.learningGoal.update({
        where: { id },
        data: {
          status: dto.status,
          reviews: { create: { actorId: actorId, note, status: dto.status } },
        },
      });
      await this.audit(
        tx,
        dojoId,
        studentId,
        actorId,
        'GOAL_REVIEWED',
        'LearningGoal',
        id,
      );
      return { ok: true };
    });
  }
  async readiness(dojoId: string, studentId: string, actorId: string) {
    const access = await this.access(dojoId, studentId, actorId);
    const evaluation =
      (await this.grades.evaluate(dojoId, [studentId])).get(studentId) ?? null;
    const target = evaluation?.nextGrade ?? null;
    const saved = target
      ? await this.prisma.examReadiness.findUnique({
          where: {
            dojoId_studentId_gradeId: {
              dojoId: dojoId,
              studentId: studentId,
              gradeId: target.id,
            },
          },
        })
      : null;
    const current = saved?.gradeSince === evaluation?.since ? saved : null;
    const participation = await participationState(
      this.prisma,
      dojoId,
      studentId,
    );
    const checks = Array.isArray(current?.checks)
      ? current.checks.filter(
          (c): c is string => typeof c === 'string' && CHECKS.includes(c),
        )
      : [];
    await this.access(dojoId, studentId, actorId);
    return {
      canEdit: access.staff,
      target,
      evaluation,
      participation,
      checks,
      note: current?.note ?? '',
      updatedAt: saved?.updatedAt ?? null,
      reviewedAt: current?.updatedAt ?? null,
      gradeSince: evaluation?.since ?? null,
      ready: Boolean(
        target &&
        current &&
        checks.length === CHECKS.length &&
        participation === 'ACTIVE' &&
        evaluation?.requirements?.met,
      ),
      advisory: true,
    };
  }
  async saveReadiness(
    dojoId: string,
    studentId: string,
    actorId: string,
    dto: ReadinessDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.locked(tx, dojoId, studentId, actorId)).staff)
        throw new ForbiddenException(
          'Solo instructores revisan la preparación técnica',
        );
      await tx.$queryRaw`SELECT "id" FROM "StudentGrade" WHERE "dojoId"=${dojoId} AND "userId"=${studentId} FOR UPDATE`;
      const evaluation = (
        await this.grades.evaluate(dojoId, [studentId], new Date(), tx)
      ).get(studentId);
      if (
        !evaluation?.nextGrade ||
        evaluation.nextGrade.id !== dto.gradeId ||
        evaluation.since !== dto.gradeSince
      )
        throw new ConflictException(
          'El próximo grado cambió. Recarga la preparación.',
        );
      const where = {
        dojoId_studentId_gradeId: {
          dojoId: dojoId,
          studentId: studentId,
          gradeId: dto.gradeId,
        },
      };
      const previous = await tx.examReadiness.findUnique({ where });
      if (
        (previous?.updatedAt.toISOString() ?? undefined) !==
        dto.expectedUpdatedAt
      )
        throw new ConflictException(
          'La revisión cambió. Recarga antes de guardar.',
        );
      const data = {
        checks: dto.checks,
        note: dto.note.trim(),
        updatedById: actorId,
        gradeSince: evaluation.since,
      };
      const row = await tx.examReadiness.upsert({
        where,
        create: {
          dojoId: dojoId,
          studentId: studentId,
          gradeId: dto.gradeId,
          ...data,
        },
        update: data,
      });
      await this.audit(
        tx,
        dojoId,
        studentId,
        actorId,
        'EXAM_READINESS_REVIEWED',
        'ExamReadiness',
        row.id,
      );
      return { ok: true };
    });
  }
}
