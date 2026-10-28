import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { nowInChile } from '../schedule/schedule.util';
import {
  schoolLock,
  staffAccess,
  validDay,
  continuityAudit,
} from '../school-management/continuity-access';
import { assertTeachingAccess } from '../school-functions/function-access';
import { isMinor, guardianManaged } from '../authorization/student-access';
import { SpaceDto, ResourcePlanDto, ResourceVersionDto } from './resources.dto';
import {
  assertResourceCalendar,
  syncResourceCalendar,
  resourceSessions,
  minutes,
} from './resource-calendar';
const iso = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
@Injectable()
export class ResourcesService {
  constructor(private readonly db: PrismaService) {}
  async view(dojoId: string, actorId: string) {
    await assertTeachingAccess(this.db, dojoId, actorId);
    const today = nowInChile().date;
    const [member, spaces, slots, team, events, plans] = await Promise.all([
      this.db.dojoMembership.findUnique({
        where: { userId_dojoId: { dojoId, userId: actorId } },
        select: { role: true },
      }),
      this.db.trainingSpace.findMany({
        where: { dojoId },
        orderBy: { name: 'asc' },
      }),
      this.db.classSlot.findMany({
        where: { dojoId, archivedAt: null },
        select: {
          id: true,
          name: true,
          weekday: true,
          startTime: true,
          endTime: true,
        },
        orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
      }),
      this.db.dojoMembership.findMany({
        where: {
          dojoId,
          role: { in: ['PROFESSOR', 'INSTRUCTOR'] },
          user: { emailVerifiedAt: { not: null } },
        },
        select: { user: { select: { id: true, name: true } } },
      }),
      this.db.dojoEvent.findMany({
        where: { dojoId, date: { gte: new Date(today) } },
        select: { id: true, title: true, date: true, time: true },
        orderBy: { date: 'asc' },
        take: 200,
      }),
      this.db.classResourcePlan.findMany({
        where: { dojoId },
        include: {
          instructor: { select: { name: true } },
          space: { select: { name: true } },
          slot: { select: { name: true } },
          event: { select: { title: true, date: true, time: true } },
        },
        orderBy: { startDate: 'desc' },
        take: 500,
      }),
    ]);
    await assertTeachingAccess(this.db, dojoId, actorId);
    let sessions: Awaited<ReturnType<typeof resourceSessions>> = [],
      warning: string | null = null;
    try {
      sessions = await resourceSessions(
        this.db,
        dojoId,
        today,
        new Date(Date.parse(today) + 366 * 86400000).toISOString().slice(0, 10),
      );
    } catch (e) {
      warning = e instanceof Error ? e.message : 'Revisa las asignaciones.';
    }
    return {
      warning,
      today,
      canAnnounce: member?.role === 'PROFESSOR',
      spaces,
      slots,
      team: team.map((m) => m.user),
      events: events.map((e) => ({ ...e, date: iso(e.date) })),
      plans: plans.map((p) => ({
        ...p,
        startDate: iso(p.event?.date ?? p.startDate),
        endDate: iso(p.event?.date ?? p.endDate),
        cancelledFrom: iso(p.cancelledFrom),
        startTime: p.event?.time ?? p.startTime,
      })),
      sessions,
    };
  }
  async saveSpace(
    dojoId: string,
    actorId: string,
    body: SpaceDto,
    id?: string,
  ) {
    const name = body.name.trim();
    if (name.length < 2)
      throw new BadRequestException('Escribe el nombre del espacio.');
    return this.db.$transaction(
      async (tx) => {
        await schoolLock(tx, dojoId);
        await staffAccess(tx, dojoId, actorId);
        const old = id
          ? await tx.trainingSpace.findFirst({ where: { id, dojoId } })
          : null;
        if (id && (!old || old.archivedAt))
          throw new NotFoundException('Espacio no disponible.');
        if ((old?.version ?? null) !== (body.expectedVersion ?? null))
          throw new ConflictException(
            'El espacio cambió. Actualiza antes de guardar.',
          );
        if (
          !old &&
          (await tx.trainingSpace.count({
            where: { dojoId, archivedAt: null },
          })) >= 50
        )
          throw new BadRequestException(
            'Puedes mantener hasta cincuenta espacios activos.',
          );
        if (
          await tx.trainingSpace.findFirst({
            where: {
              dojoId,
              name: { equals: name, mode: 'insensitive' },
              ...(id ? { id: { not: id } } : {}),
            },
          })
        )
          throw new ConflictException(
            'Ya existe un espacio con ese nombre en esta escuela.',
          );
        const data = {
          name,
          capacity: body.capacity ?? null,
          version: randomUUID(),
        };
        const saved = old
          ? await tx.trainingSpace.update({ where: { id: old.id }, data })
          : await tx.trainingSpace.create({ data: { dojoId, ...data } });
        await syncResourceCalendar(tx, dojoId);
        await continuityAudit(
          tx,
          dojoId,
          actorId,
          'TrainingSpace',
          saved.id,
          'SPACE_SAVED',
          'Espacio actualizado: ' + name,
        );
        return saved;
      },
      { timeout: 30000 },
    );
  }
  async archiveSpace(
    dojoId: string,
    actorId: string,
    id: string,
    body: ResourceVersionDto,
  ) {
    return this.db.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId);
      const row = await tx.trainingSpace.findFirst({ where: { id, dojoId } });
      if (!row || row.archivedAt || row.version !== body.expectedVersion)
        throw new ConflictException(
          'El espacio cambió. Actualiza antes de archivarlo.',
        );
      const today = new Date(nowInChile().date);
      if (
        await tx.classResourcePlan.count({
          where: {
            dojoId,
            spaceId: id,
            endDate: { gte: today },
            OR: [{ cancelledFrom: null }, { cancelledFrom: { gt: today } }],
          },
        })
      )
        throw new ConflictException(
          'Retira o cambia las asignaciones vigentes antes de archivar el espacio.',
        );
      await tx.trainingSpace.update({
        where: { id },
        data: { archivedAt: new Date(), version: randomUUID() },
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'TrainingSpace',
        id,
        'SPACE_ARCHIVED',
        'Espacio archivado',
      );
      return { ok: true };
    });
  }
  async savePlan(
    dojoId: string,
    actorId: string,
    body: ResourcePlanDto,
    id?: string,
  ) {
    const today = nowInChile().date,
      start = validDay(body.startDate),
      end = validDay(body.endDate);
    if (
      end < start ||
      body.endDate < today ||
      end.getTime() > Date.parse(today) + 366 * 86400000 ||
      body.note.trim().length < 3
    )
      throw new BadRequestException(
        'Revisa el período del próximo año y escribe una descripción pública.',
      );
    if (!body.instructorId && !body.spaceId)
      throw new BadRequestException('Asigna un instructor o un espacio.');
    if (body.slotId && body.eventId)
      throw new BadRequestException('Selecciona una clase o una actividad.');
    if (body.replacement && (!body.slotId || !body.instructorId))
      throw new BadRequestException(
        'Un reemplazo requiere una clase y un instructor.',
      );
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          dojoId,
          actorId,
          id: id ?? null,
          ...body,
          note: body.note.trim(),
        }),
      )
      .digest('hex');
    return this.db.$transaction(
      async (tx) => {
        await schoolLock(tx, dojoId);
        await staffAccess(tx, dojoId, actorId);
        const replay = await tx.classResourcePlan.findUnique({
          where: { requestId: body.requestId },
        });
        if (replay) {
          if (
            replay.payloadHash !== hash ||
            replay.dojoId !== dojoId ||
            replay.createdById !== actorId
          )
            throw new ConflictException(
              'El envío corresponde a otra asignación.',
            );
          return { id: replay.id, version: replay.version };
        }
        const old = id
          ? await tx.classResourcePlan.findFirst({ where: { id, dojoId } })
          : null;
        if (id && (!old || old.cancelledFrom))
          throw new NotFoundException('Asignación no disponible.');
        if ((old?.version ?? null) !== (body.expectedVersion ?? null))
          throw new ConflictException(
            'La asignación cambió. Actualiza antes de guardar.',
          );
        if (!old && body.startDate < today)
          throw new BadRequestException(
            'Las nuevas asignaciones comienzan hoy o después.',
          );
        const slot = body.slotId
            ? await tx.classSlot.findFirst({
                where: { id: body.slotId, dojoId, archivedAt: null },
              })
            : null,
          event = body.eventId
            ? await tx.dojoEvent.findFirst({
                where: { id: body.eventId, dojoId },
              })
            : null;
        if ((body.slotId && !slot) || (body.eventId && !event))
          throw new BadRequestException(
            'La clase o actividad no pertenece a esta escuela.',
          );
        if (body.instructorId) {
          await tx.$queryRaw`SELECT "id" FROM "DojoMembership" WHERE "dojoId"=${dojoId} AND "userId"=${body.instructorId} FOR SHARE`;
          const teacher = await tx.dojoMembership.findUnique({
            where: { userId_dojoId: { dojoId, userId: body.instructorId } },
            include: {
              user: {
                select: {
                  birthDate: true,
                  accessMode: true,
                  emailVerifiedAt: true,
                },
              },
            },
          });
          if (
            !teacher ||
            !['PROFESSOR', 'INSTRUCTOR'].includes(teacher.role) ||
            !teacher.user.emailVerifiedAt ||
            guardianManaged(teacher.user)
          )
            throw new BadRequestException(
              'Selecciona un docente vigente, independiente y con correo verificado.',
            );
        }
        if (
          body.spaceId &&
          !(await tx.trainingSpace.findFirst({
            where: { id: body.spaceId, dojoId, archivedAt: null },
          }))
        )
          throw new BadRequestException(
            'El espacio no está disponible en esta escuela.',
          );
        if (!slot && !event && body.title.trim().length < 3)
          throw new BadRequestException('Escribe el nombre de la actividad.');
        const first = event
            ? event.date
            : old && old.startDate < new Date(today)
              ? new Date(today)
              : start,
          last = event ? event.date : end;
        if (first < new Date(today) || last < first)
          throw new BadRequestException(
            'Revisa las fechas futuras de la asignación.',
          );
        if (!slot && first.getTime() !== last.getTime())
          throw new BadRequestException(
            'Una reserva de actividad corresponde a un solo día.',
          );
        if (
          slot &&
          !Array.from(
            {
              length: Math.min(
                7,
                Math.floor((last.getTime() - first.getTime()) / 86400000) + 1,
              ),
            },
            (_, i) => new Date(first.getTime() + i * 86400000).getUTCDay() || 7,
          ).includes(slot.weekday)
        )
          throw new BadRequestException(
            'El período no incluye el día semanal de esta clase.',
          );
        const startTime = slot?.startTime ?? event?.time ?? body.startTime,
          endTime = slot?.endTime ?? body.endTime,
          duration = minutes(endTime) - minutes(startTime);
        if (
          duration < 1 ||
          duration > 1439 ||
          minutes(startTime) + duration >= 1440
        )
          throw new BadRequestException(
            'Define inicio y término dentro del mismo día.',
          );
        if (
          (await tx.classResourcePlan.count({
            where: {
              dojoId,
              endDate: { gte: new Date(today) },
              OR: [
                { cancelledFrom: null },
                { cancelledFrom: { gt: new Date(today) } },
              ],
            },
          })) >= 200 &&
          !old
        )
          throw new BadRequestException(
            'Puedes mantener hasta doscientas asignaciones vigentes.',
          );
        if (
          event &&
          (await tx.classResourcePlan.count({
            where: {
              dojoId,
              eventId: event.id,
              id: { not: id ?? '' },
              OR: [{ cancelledFrom: null }, { cancelledFrom: { gt: first } }],
            },
          }))
        )
          throw new ConflictException(
            'La actividad ya tiene una reserva. Edítala desde su asignación.',
          );
        if (old)
          await tx.classResourcePlan.update({
            where: { id: old.id },
            data: { cancelledFrom: new Date(today), version: randomUUID() },
          });
        const row = await tx.classResourcePlan.create({
          data: {
            dojoId,
            slotId: slot?.id ?? null,
            eventId: event?.id ?? null,
            title: slot?.name ?? event?.title ?? body.title.trim(),
            startDate: first,
            endDate: last,
            startTime,
            durationMinutes: duration,
            instructorId: body.instructorId ?? null,
            spaceId: body.spaceId ?? null,
            replacement: body.replacement,
            note: body.note.trim(),
            version: randomUUID(),
            requestId: body.requestId,
            payloadHash: hash,
            createdById: actorId,
          },
        });
        const sessions = await assertResourceCalendar(tx, dojoId);
        await syncResourceCalendar(tx, dojoId, sessions);
        await continuityAudit(
          tx,
          dojoId,
          actorId,
          'ClassResourcePlan',
          row.id,
          'RESOURCE_PLAN_SAVED',
          'Asignación: ' + row.title + ' · ' + iso(first) + ' a ' + iso(last),
        );
        return { id: row.id, version: row.version };
      },
      { timeout: 30000 },
    );
  }
  async withdraw(
    dojoId: string,
    actorId: string,
    id: string,
    body: ResourceVersionDto,
  ) {
    return this.db.$transaction(
      async (tx) => {
        await schoolLock(tx, dojoId);
        await staffAccess(tx, dojoId, actorId);
        const row = await tx.classResourcePlan.findFirst({
          where: { id, dojoId },
        });
        if (!row || row.cancelledFrom || row.version !== body.expectedVersion)
          throw new ConflictException(
            'La asignación cambió. Actualiza antes de retirarla.',
          );
        await tx.classResourcePlan.update({
          where: { id },
          data: {
            cancelledFrom: new Date(nowInChile().date),
            version: randomUUID(),
          },
        });
        await syncResourceCalendar(tx, dojoId);
        await continuityAudit(
          tx,
          dojoId,
          actorId,
          'ClassResourcePlan',
          id,
          'RESOURCE_PLAN_WITHDRAWN',
          'Asignación retirada desde hoy; historial conservado',
        );
        return { ok: true };
      },
      { timeout: 30000 },
    );
  }
  async announce(
    dojoId: string,
    actorId: string,
    id: string,
    body: ResourceVersionDto,
  ) {
    return this.db.$transaction(async (tx) => {
      await schoolLock(tx, dojoId);
      await staffAccess(tx, dojoId, actorId, true);
      const row = await tx.classResourcePlan.findFirst({
        where: { id, dojoId },
        include: {
          slot: true,
          instructor: { select: { name: true } },
          space: { select: { name: true } },
        },
      });
      if (
        !row ||
        row.cancelledFrom ||
        row.endDate < new Date(nowInChile().date) ||
        row.version !== body.expectedVersion ||
        !row.replacement ||
        !row.slot
      )
        throw new ConflictException(
          'El reemplazo ya no está disponible para avisar.',
        );
      if (row.announcementId) return { id: row.announcementId };
      const students = await tx.dojoMembership.findMany({
          where: {
            dojoId,
            role: 'STUDENT',
            ...(row.slot.rosterConfigured
              ? { userId: { in: row.slot.studentIds } }
              : {}),
          },
          select: { userId: true },
        }),
        links = await tx.guardianLink.findMany({
          where: { dojoId, studentId: { in: students.map((s) => s.userId) } },
          include: {
            guardian: { select: { birthDate: true, accessMode: true } },
          },
        });
      const adults = links.filter(
          (l) => !guardianManaged(l.guardian) && !isMinor(l.guardian.birthDate),
        ),
        ids = [
          ...new Set([
            ...students.map((s) => s.userId),
            ...adults.map((l) => l.guardianId),
          ]),
        ];
      if (!ids.length)
        throw new BadRequestException(
          'La clase no tiene destinatarios actuales.',
        );
      const message = await tx.schoolAnnouncement.create({
        data: {
          dojoId,
          publishedById: actorId,
          title: ('Reemplazo de instructor · ' + row.slot.name).slice(0, 120),
          body: `Del ${iso(row.startDate)} al ${iso(row.endDate)}, la clase ${row.slot.name} estará a cargo de ${row.instructor?.name ?? 'su docente asignado'}.${row.space ? ' Espacio: ' + row.space.name + '.' : ''} ${row.note}`,
          receipts: {
            create: ids.map((userId) => ({
              userId,
              audienceRole: adults.some((l) => l.guardianId === userId)
                ? 'GUARDIAN'
                : 'STUDENT',
            })),
          },
        },
      });
      await tx.classResourcePlan.update({
        where: { id },
        data: { announcementId: message.id },
      });
      await continuityAudit(
        tx,
        dojoId,
        actorId,
        'ClassResourcePlan',
        id,
        'REPLACEMENT_ANNOUNCED',
        'Aviso de reemplazo publicado para la clase',
      );
      return { id: message.id };
    });
  }
}
