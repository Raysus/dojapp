import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { nowInChile } from '../schedule/schedule.util';
const DAY = 86400000;
export const minutes = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};
const time = (value: number) =>
  `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
const day = (value: Date) => value.toISOString().slice(0, 10);
export type ResourceSession = {
  date: string;
  startTime: string;
  endTime: string;
  slotId: string | null;
  spaceId: string | null;
  instructorId: string | null;
  spaceName: string | null;
  instructorName: string | null;
  title: string;
  replacement: boolean;
  note: string;
  planIds: string[];
};
export async function resourceSessions(
  db: Prisma.TransactionClient,
  dojoId: string,
  from: string,
  until: string,
) {
  const plans = await db.classResourcePlan.findMany({
    where: {
      dojoId,
      OR: [
        {
          slotId: { not: null },
          startDate: { lte: new Date(until) },
          endDate: { gte: new Date(from) },
        },
        {
          slotId: null,
          eventId: null,
          startDate: { gte: new Date(from), lte: new Date(until) },
        },
        { event: { date: { gte: new Date(from), lte: new Date(until) } } },
      ],
    },
    include: {
      slot: true,
      event: true,
      instructor: { select: { id: true, name: true } },
      space: true,
    },
  });
  if (!plans.length) return [] as ResourceSession[];
  const [exceptions, vacations] = await Promise.all([
    db.classException.findMany({
      where: {
        dojoId,
        active: true,
        resourceManaged: false,
        date: { gte: new Date(from), lte: new Date(until) },
      },
    }),
    db.classVacation.findMany({
      where: {
        dojoId,
        startDate: { lte: new Date(until) },
        endDate: { gte: new Date(from) },
      },
    }),
  ]);
  const result: ResourceSession[] = [];
  for (let at = Date.parse(from); at <= Date.parse(until); at += DAY) {
    const date = day(new Date(at)),
      weekday = new Date(at).getUTCDay() || 7;
    const current = plans.filter((p) => {
      const first = p.event?.date ?? p.startDate,
        last = p.event?.date ?? p.endDate;
      return (
        day(first) <= date &&
        day(last) >= date &&
        (!p.cancelledFrom || day(p.cancelledFrom) > date) &&
        (!p.slot || (!p.slot.archivedAt && p.slot.weekday === weekday))
      );
    });
    const slotIds = [
      ...new Set(current.flatMap((p) => (p.slotId ? [p.slotId] : []))),
    ];
    for (const slotId of slotIds) {
      const own = current.filter((p) => p.slotId === slotId),
        base = own.filter((p) => !p.replacement),
        sub = own.filter((p) => p.replacement),
        slot = own[0].slot!;
      if (base.length > 1 || sub.length > 1)
        throw new ConflictException(
          `Hay asignaciones superpuestas para ${slot.name} el ${date}.`,
        );
      const cancelled =
        exceptions.some(
          (e) =>
            day(e.date) === date &&
            e.status === 'CANCELLED' &&
            (!e.slotId || e.slotId === slotId),
        ) ||
        vacations.some(
          (v) =>
            day(v.startDate) <= date &&
            day(v.endDate) >= date &&
            (!v.cancelledFrom || day(v.cancelledFrom) > date),
        );
      if (cancelled) continue;
      const change = exceptions.find(
          (e) =>
            day(e.date) === date &&
            e.slotId === slotId &&
            e.status === 'CHANGED',
        ),
        startTime = change?.startTime ?? slot.startTime,
        duration = base[0]?.durationMinutes ?? sub[0]?.durationMinutes ?? 60,
        endTime =
          change?.endTime ??
          slot.endTime ??
          time(minutes(startTime) + duration),
        instructor = sub[0]?.instructor ?? base[0]?.instructor,
        space = sub[0]?.space ?? base[0]?.space;
      if (
        minutes(endTime) > 1440 ||
        minutes(endTime) <= minutes(startTime) ||
        endTime === '24:00'
      )
        throw new ConflictException(
          `Revisa el término de ${slot.name}; la reserva debe finalizar dentro del mismo día.`,
        );
      if (
        change?.replacementName &&
        instructor?.name &&
        change.replacementName.trim() !== instructor.name.trim()
      )
        throw new ConflictException(
          `Revisa el reemplazo de ${slot.name} desde Espacios y reemplazos antes de cambiar el nombre en el calendario.`,
        );
      const roster = slot.rosterConfigured ? slot.studentIds.length : 0;
      if (
        space?.capacity &&
        Math.max(roster, slot.capacity ?? 0) > space.capacity
      )
        throw new ConflictException(
          `El cupo de ${slot.name} supera la capacidad de ${space.name}.`,
        );
      if (space?.archivedAt)
        throw new ConflictException(
          'Una asignación usa un espacio archivado. Revisa la planificación.',
        );
      result.push({
        date,
        startTime,
        endTime,
        slotId,
        spaceId: space?.id ?? null,
        instructorId: instructor?.id ?? null,
        spaceName: space?.name ?? null,
        instructorName: instructor?.name ?? null,
        title: slot.name,
        replacement: sub.length > 0,
        note: [base[0]?.note, sub[0]?.note].filter(Boolean).join(' · '),
        planIds: own.map((p) => p.id),
      });
    }
    for (const p of current.filter((p) => !p.slotId)) {
      const startTime = p.event?.time ?? p.startTime,
        end = time(minutes(startTime) + p.durationMinutes);
      if (minutes(startTime) + p.durationMinutes >= 1440)
        throw new ConflictException(
          'La reserva de actividad debe finalizar dentro del mismo día.',
        );
      if (p.space?.archivedAt)
        throw new ConflictException('La actividad usa un espacio archivado.');
      result.push({
        date,
        startTime,
        endTime: end,
        slotId: null,
        spaceId: p.spaceId,
        instructorId: p.instructorId,
        spaceName: p.space?.name ?? null,
        instructorName: p.instructor?.name ?? null,
        title: p.event?.title ?? p.title,
        replacement: false,
        note: p.note,
        planIds: [p.id],
      });
    }
  }
  return result;
}
export function assertNoResourceConflicts(
  sessions: ResourceSession[],
  foreign = false,
) {
  const groups = new Map<string, ResourceSession[]>();
  for (const row of sessions)
    for (const resource of [
      row.spaceId ? 'space:' + row.spaceId : null,
      row.instructorId ? 'instructor:' + row.instructorId : null,
    ].filter((v): v is string => !!v)) {
      const key = row.date + resource,
        group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
  for (const group of groups.values()) {
    group.sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let i = 1; i < group.length; i++) {
      const prior = group
        .slice(0, i)
        .find((row) => minutes(row.endTime) > minutes(group[i].startTime));
      if (prior)
        throw new ConflictException(
          foreign
            ? 'El instructor tiene otra asignación en ese horario.'
            : `Coinciden ${prior.title} y ${group[i].title} el ${group[i].date}. Revisa el espacio o instructor asignado.`,
        );
    }
  }
}
export async function assertResourceCalendar(
  db: Prisma.TransactionClient,
  dojoId: string,
) {
  const from = nowInChile().date,
    until = day(new Date(Date.parse(from) + 366 * DAY)),
    sessions = await resourceSessions(db, dojoId, from, until);
  assertNoResourceConflicts(sessions);
  const ids = [
    ...new Set(
      sessions.flatMap((s) => (s.instructorId ? [s.instructorId] : [])),
    ),
  ].sort();
  for (const id of ids)
    await db.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${id} FOR UPDATE`;
  const foreign = ids.length
    ? await db.classResourcePlan.findMany({
        where: {
          dojoId: { not: dojoId },
          instructorId: { in: ids },
          endDate: { gte: new Date(from) },
          OR: [
            { cancelledFrom: null },
            { cancelledFrom: { gt: new Date(from) } },
          ],
        },
        select: { dojoId: true },
      })
    : [];
  const other: ResourceSession[] = [];
  for (const id of [...new Set(foreign.map((p) => p.dojoId))]) {
    try {
      other.push(
        ...(await resourceSessions(db, id, from, until))
          .filter((s) => !!s.instructorId && ids.includes(s.instructorId))
          .map((s) => ({ ...s, spaceId: null })),
      );
    } catch {
      throw new ConflictException(
        'No se pudo confirmar la disponibilidad del instructor en ese horario. Revisa sus asignaciones.',
      );
    }
  }
  assertNoResourceConflicts(
    [...sessions.map((s) => ({ ...s, spaceId: null })), ...other],
    true,
  );
  return sessions;
}
/** Materializes only resource metadata. Manual cancellations, times and notes remain authoritative. */
export async function syncResourceCalendar(
  db: Prisma.TransactionClient,
  dojoId: string,
  sessions?: ResourceSession[],
) {
  const from = nowInChile().date,
    until = day(new Date(Date.parse(from) + 366 * DAY)),
    rows = sessions ?? (await assertResourceCalendar(db, dojoId));
  const existing = await db.classException.findMany({
    where: { dojoId, date: { gte: new Date(from), lte: new Date(until) } },
  });
  const desired = new Map(
    rows.filter((s) => s.slotId).map((s) => [s.date + ':' + s.slotId, s]),
  );
  for (const row of existing) {
    const key = day(row.date) + ':' + row.slotId;
    if (desired.has(key)) continue;
    if (row.resourceManaged) {
      if (row.active)
        await db.classException.update({
          where: { id: row.id },
          data: {
            active: false,
            resourceInstructorName: null,
            resourceSpaceName: null,
            resourceEndTime: null,
            resourceNote: null,
            resourceReplacement: false,
          },
        });
    } else if (
      row.resourceInstructorName ||
      row.resourceSpaceName ||
      row.resourceEndTime ||
      row.resourceNote
    )
      await db.classException.update({
        where: { id: row.id },
        data: {
          resourceInstructorName: null,
          resourceSpaceName: null,
          resourceEndTime: null,
          resourceNote: null,
          resourceReplacement: false,
        },
      });
  }
  for (const session of desired.values()) {
    const date = new Date(session.date),
      slotId = session.slotId!,
      row = existing.find(
        (e) => day(e.date) === session.date && e.slotId === slotId,
      );
    const values = {
      resourceInstructorName: session.instructorName,
      resourceSpaceName: session.spaceName,
      resourceEndTime: session.endTime,
      resourceNote: session.note,
      resourceReplacement: session.replacement,
    };
    if (
      row &&
      row.active &&
      row.resourceInstructorName === values.resourceInstructorName &&
      row.resourceSpaceName === values.resourceSpaceName &&
      row.resourceEndTime === values.resourceEndTime &&
      row.resourceNote === values.resourceNote &&
      row.resourceReplacement === values.resourceReplacement
    )
      continue;
    if (!row)
      await db.classException.create({
        data: {
          dojoId,
          date,
          slotId,
          status: 'CHANGED',
          active: true,
          note: 'Organización de la clase',
          resourceManaged: true,
          ...values,
        },
      });
    else
      await db.classException.update({
        where: { id: row.id },
        data: {
          ...values,
          ...(!row.active
            ? {
                status: 'CHANGED',
                active: true,
                note: 'Organización de la clase',
                replacementName: null,
                startTime: null,
                endTime: null,
                resourceManaged: true,
              }
            : {}),
        },
      });
  }
}
