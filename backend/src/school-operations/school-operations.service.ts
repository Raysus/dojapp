import { syncResourceCalendar } from '../workflow/resource-calendar';
import { isMinor } from '../authorization/student-access';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';
import { FamilyAccessService } from '../authorization/family-access.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  ClassExceptionDto,
  PublishAnnouncementDto,
} from './school-operations.dto';
import { calendarChanges } from './class-calendar';
@Injectable()
export class SchoolOperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthorizationService,
    private readonly family: FamilyAccessService,
  ) {}
  async reader(dojoId: string, userId: string) {
    const [user, member] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      }),
      this.prisma.dojoMembership.findUnique({
        where: { userId_dojoId: { userId, dojoId } },
        select: { role: true },
      }),
    ]);
    if (
      user?.role === 'ADMIN' ||
      member?.role === 'PROFESSOR' ||
      member?.role === 'INSTRUCTOR'
    )
      return { staff: true, students: [] as string[] };
    const students = member?.role === 'STUDENT' ? [userId] : [];
    const links = await this.prisma.guardianLink.findMany({
      where: { guardianId: userId, dojoId },
      select: { studentId: true },
    });
    for (const link of links) {
      try {
        await this.family.assertGuardian(userId, link.studentId, dojoId);
        students.push(link.studentId);
      } catch (e) {
        if (
          !(e instanceof ForbiddenException) &&
          (e as { status?: number }).status !== 404
        )
          throw e;
      }
    }
    if (!students.length)
      throw new ForbiddenException('No tienes acceso a esta escuela');
    return { staff: false, students };
  }
  async calendar(dojoId: string, userId: string) {
    const access = await this.reader(dojoId, userId);
    const today = nowInChile().date;
    const until = new Date(new Date(today).getTime() + 366 * 86400000)
      .toISOString()
      .slice(0, 10);
    const rows = (
      await calendarChanges(this.prisma, [dojoId], today, until)
    ).sort(
      (a, b) =>
        a.date.getTime() - b.date.getTime() ||
        a.slotId.localeCompare(b.slotId) ||
        a.id.localeCompare(b.id),
    );
    const slots = await this.prisma.classSlot.findMany({
      where: { dojoId },
      select: {
        id: true,
        name: true,
        rosterConfigured: true,
        studentIds: true,
      },
    });
    const makeups = access.staff
      ? []
      : await this.prisma.absenceNotice.findMany({
          where: {
            dojoId,
            studentId: { in: access.students },
            makeupStatus: 'CONFIRMED',
            makeupDate: { gte: new Date(today) },
          },
          select: { makeupSlotId: true, makeupDate: true },
        });
    const result = rows
      .filter(
        (r) =>
          access.staff ||
          !r.slotId ||
          slots.some(
            (s) =>
              s.id === r.slotId &&
              (!s.rosterConfigured ||
                access.students.some((id) => s.studentIds.includes(id))),
          ) ||
          makeups.some(
            (m) =>
              m.makeupSlotId === r.slotId &&
              m.makeupDate?.getTime() === r.date.getTime(),
          ),
      )
      .map((r) => ({
        ...r,
        date: r.date.toISOString().slice(0, 10),
        className:
          slots.find((s) => s.id === r.slotId)?.name ?? 'Toda la escuela',
      }));
    await this.reader(dojoId, userId);
    return result;
  }
  async saveException(dojoId: string, actorId: string, dto: ClassExceptionDto) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    const today = nowInChile().date,
      date = new Date(dto.date);
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== dto.date ||
      dto.date < today ||
      date.getTime() > new Date(today).getTime() + 366 * 86400000
    )
      throw new BadRequestException(
        'Elige una fecha válida desde hoy y dentro de un año',
      );
    const slotId = dto.slotId ?? '';
    const slot = slotId
      ? await this.prisma.classSlot.findFirst({
          where: { id: slotId, dojoId, archivedAt: null },
        })
      : null;
    if (slotId && (!slot || slot.weekday !== (date.getUTCDay() || 7)))
      throw new BadRequestException('La clase no corresponde a esa fecha');
    if (!slotId && dto.status !== 'CANCELLED')
      throw new BadRequestException(
        'Un feriado de toda la escuela debe suspender clases',
      );
    if (
      dto.status === 'CHANGED' &&
      !dto.startTime &&
      !dto.replacementName?.trim()
    )
      throw new BadRequestException('Indica una nueva hora o un reemplazo');
    if (
      dto.status === 'CHANGED' &&
      (dto.endTime ?? slot?.endTime) &&
      (dto.endTime ?? slot!.endTime!) <= (dto.startTime ?? slot!.startTime)
    )
      throw new BadRequestException('El término debe ser posterior al inicio');
    if (dto.note.trim().length < 3)
      throw new BadRequestException('Explica el cambio para las familias');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${dojoId} ORDER BY "id" FOR UPDATE`;
      const row = await tx.classException.upsert({
        where: { dojoId_date_slotId: { dojoId, date, slotId } },
        create: {
          dojoId,
          date,
          slotId,
          status: dto.status,
          startTime: dto.status === 'CHANGED' ? dto.startTime : null,
          endTime: dto.status === 'CHANGED' ? dto.endTime : null,
          replacementName:
            dto.status === 'CHANGED'
              ? dto.replacementName?.trim() || null
              : null,
          note: dto.note.trim(),
        },
        update: {
          resourceManaged: false,
          active: true,
          status: dto.status,
          startTime: dto.status === 'CHANGED' ? (dto.startTime ?? null) : null,
          endTime: dto.status === 'CHANGED' ? (dto.endTime ?? null) : null,
          replacementName:
            dto.status === 'CHANGED'
              ? dto.replacementName?.trim() || null
              : null,
          note: dto.note.trim(),
        },
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'CLASS_EXCEPTION',
          entityId: row.id,
          action: 'CALENDAR_CHANGED',
          summary: `Calendario actualizado: ${dto.date} · ${dto.status}`,
        },
      });
      await syncResourceCalendar(tx, dojoId);
      return { id: row.id };
    });
  }
  async withdrawException(dojoId: string, actorId: string, id: string) {
    await this.authz.assertInstructorInDojo(actorId, dojoId);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "dojoId"=${dojoId} ORDER BY "id" FOR UPDATE`;
      const changed = await tx.classException.updateMany({
        where: {
          id,
          dojoId,
          active: true,
          date: { gte: new Date(nowInChile().date) },
        },
        data: { active: false },
      });
      if (!changed.count)
        throw new NotFoundException('No hay un cambio vigente para retirar');
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'CLASS_EXCEPTION',
          entityId: id,
          action: 'CALENDAR_WITHDRAWN',
          summary: 'Se retiró una excepción de calendario',
        },
      });
      await syncResourceCalendar(tx, dojoId);
      return { ok: true };
    });
  }
  async announcements(dojoId: string, userId: string) {
    const access = await this.reader(dojoId, userId);
    const rows = await this.prisma.schoolAnnouncement.findMany({
      where: {
        dojoId,
        ...(access.staff
          ? {}
          : { active: true, receipts: { some: { userId } } }),
      },
      orderBy: { publishedAt: 'desc' },
      take: 100,
      select: {
        id: true,
        active: true,
        title: true,
        body: true,
        publishedAt: true,
        receipts: { where: { userId }, select: { readAt: true } },
      },
    });
    await this.reader(dojoId, userId);
    return rows.map((r) => ({
      id: r.id,
      active: r.active,
      title: r.title,
      body: r.body,
      publishedAt: r.publishedAt,
      readAt: r.receipts[0]?.readAt ?? null,
      canConfirm: r.active && r.receipts.length > 0,
    }));
  }
  async publish(dojoId: string, actorId: string, dto: PublishAnnouncementDto) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    if (dto.title.trim().length < 3 || dto.body.trim().length < 5)
      throw new BadRequestException('Completa el título y el mensaje');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR NO KEY UPDATE`;
      const students = await tx.dojoMembership.findMany({
        where: { dojoId, role: 'STUDENT' },
        select: { userId: true },
      });
      const links = (
        await tx.guardianLink.findMany({
          where: { dojoId, studentId: { in: students.map((s) => s.userId) } },
          select: {
            guardianId: true,
            guardian: { select: { birthDate: true } },
          },
        })
      ).filter((link) => !isMinor(link.guardian.birthDate));
      const ids = [
        ...new Set([
          ...students.map((s) => s.userId),
          ...links.map((l) => l.guardianId),
        ]),
      ];
      if (!ids.length)
        throw new BadRequestException(
          'No hay alumnos ni apoderados destinatarios',
        );
      const row = await tx.schoolAnnouncement.create({
        data: {
          dojoId,
          publishedById: actorId,
          title: dto.title.trim(),
          body: dto.body.trim(),
          receipts: {
            create: ids.map((userId) => ({
              userId,
              audienceRole: links.some((l) => l.guardianId === userId)
                ? 'GUARDIAN'
                : 'STUDENT',
            })),
          },
        },
      });
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'SCHOOL_ANNOUNCEMENT',
          entityId: row.id,
          action: 'ANNOUNCEMENT_PUBLISHED',
          summary: `Comunicado publicado para ${ids.length} cuentas destinatarias`,
        },
      });
      return { id: row.id, recipients: ids.length };
    });
  }
  async confirm(dojoId: string, actorId: string, id: string) {
    await this.reader(dojoId, actorId);
    const receipt = await this.prisma.announcementReceipt.findUnique({
      where: { announcementId_userId: { announcementId: id, userId: actorId } },
      include: { announcement: { select: { dojoId: true, active: true } } },
    });
    if (
      !receipt ||
      !receipt.announcement.active ||
      receipt.announcement.dojoId !== dojoId
    )
      throw new NotFoundException(
        'El comunicado no está disponible para tu cuenta',
      );
    const confirmed = await this.prisma.announcementReceipt.updateMany({
      where: {
        id: receipt.id,
        readAt: null,
        announcement: { dojoId, active: true },
      },
      data: { readAt: new Date() },
    });
    if (!confirmed.count && !receipt.readAt)
      throw new NotFoundException(
        'El comunicado cambió de disponibilidad. Actualiza la bandeja',
      );
    return { ok: true };
  }
  async receipts(dojoId: string, actorId: string, id: string) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    const row = await this.prisma.schoolAnnouncement.findFirst({
      where: { id, dojoId },
      select: { id: true },
    });
    if (!row) throw new NotFoundException('No existe el comunicado');
    return this.prisma.announcementReceipt.findMany({
      where: { announcementId: id },
      select: {
        userId: true,
        audienceRole: true,
        readAt: true,
        user: { select: { name: true } },
      },
      orderBy: { userId: 'asc' },
    });
  }
  async withdrawAnnouncement(dojoId: string, actorId: string, id: string) {
    await this.authz.assertProfessorInDojo(actorId, dojoId);
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.schoolAnnouncement.updateMany({
        where: { id, dojoId, active: true },
        data: { active: false },
      });
      if (!result.count)
        throw new NotFoundException('No existe el comunicado activo');
      await tx.auditEvent.create({
        data: {
          dojoId,
          actorId,
          entity: 'SCHOOL_ANNOUNCEMENT',
          entityId: id,
          action: 'ANNOUNCEMENT_WITHDRAWN',
          summary: 'Comunicado retirado; se conservan sus confirmaciones',
        },
      });
      return { ok: true };
    });
  }
}
