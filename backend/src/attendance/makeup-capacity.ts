import {
  loadContinuityEvents,
  studentStateOn,
} from '../school-records/continuity.rules';
import { trialSeats } from '../school-management/trial-capacity';
import { queueMakeupNotification } from './makeup-notification';
import { DojoRole, Prisma } from '@prisma/client';
import { nowInChile } from '../schedule/schedule.util';
import { isSessionSuspended } from '../school-operations/class-calendar';

/** All callers lock the class before notices, including the periodic sweep. */
export async function lockMakeupSlot(
  tx: Prisma.TransactionClient,
  dojoId: string,
  slotId: string | null,
) {
  await tx.$queryRaw`SELECT "id" FROM "Dojo" WHERE "id"=${dojoId} FOR SHARE`;
  if (slotId)
    await tx.$queryRaw`SELECT "id" FROM "ClassSlot" WHERE "id" = ${slotId} AND "dojoId" = ${dojoId} FOR UPDATE`;
}

/** Only reviewed, justified requests can move forward; never changes attendance. */
export async function promoteMakeups(
  tx: Prisma.TransactionClient,
  dojoId: string,
  slotId: string,
  date: Date,
  actorId: string | null,
) {
  if (date.toISOString().slice(0, 10) < nowInChile().date) return;
  const slot = await tx.classSlot.findFirst({
    where: { id: slotId, dojoId, archivedAt: null },
  });
  if (!slot || slot.weekday !== (date.getUTCDay() || 7)) return;
  if (await isSessionSuspended(tx, dojoId, date, slotId)) return;
  const waiting = await tx.absenceNotice.findMany({
    where: {
      dojoId,
      makeupSlotId: slotId,
      makeupDate: date,
      status: 'JUSTIFIED',
      makeupStatus: 'WAITLISTED',
    },
    orderBy: [{ makeupQueuedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: { student: { select: { name: true } } },
  });
  if (!waiting.length) return;
  const [members, confirmed, absences] = await Promise.all([
    tx.dojoMembership.findMany({
      where: { dojoId, role: DojoRole.STUDENT },
      select: { userId: true },
    }),
    tx.absenceNotice.findMany({
      where: {
        dojoId,
        makeupSlotId: slotId,
        makeupDate: date,
        status: 'JUSTIFIED',
        makeupStatus: 'CONFIRMED',
      },
      select: { studentId: true },
    }),
    tx.absenceNotice.findMany({
      where: {
        dojoId,
        date,
        status: 'JUSTIFIED',
        slotId: { in: ['', slotId] },
      },
      select: { studentId: true },
    }),
  ]);
  const continuity = await loadContinuityEvents(
    tx,
    dojoId,
    waiting.map((notice) => notice.studentId),
  );
  const active = new Set(members.map((row) => row.userId));
  const assigned = new Set(
    slot.rosterConfigured
      ? slot.studentIds.filter((id) => active.has(id))
      : [...active],
  );
  const booked = new Set(
    confirmed
      .filter((row) => active.has(row.studentId))
      .map((row) => row.studentId),
  );
  const absent = new Set(absences.map((row) => row.studentId));
  let occupied =
    new Set([...assigned, ...booked]).size +
    (await trialSeats(tx, dojoId, slotId, date));
  for (const notice of waiting) {
    if (
      studentStateOn(
        continuity.get(notice.studentId) ?? [],
        date.toISOString().slice(0, 10),
      ) !== 'ACTIVE' ||
      !active.has(notice.studentId) ||
      absent.has(notice.studentId) ||
      booked.has(notice.studentId)
    )
      continue;
    if (
      !assigned.has(notice.studentId) &&
      slot.capacity != null &&
      occupied >= slot.capacity
    )
      continue;
    const promoted = await tx.absenceNotice.updateMany({
      where: {
        id: notice.id,
        dojoId,
        status: 'JUSTIFIED',
        makeupStatus: 'WAITLISTED',
      },
      data: { makeupStatus: 'CONFIRMED' },
    });
    if (!promoted.count) continue;
    await queueMakeupNotification(tx, notice, {
      ...notice,
      makeupStatus: 'CONFIRMED',
    });
    if (!assigned.has(notice.studentId)) occupied++;
    booked.add(notice.studentId);
    await tx.auditEvent.create({
      data: {
        dojoId,
        actorId,
        entity: 'ABSENCE_NOTICE',
        entityId: notice.id,
        action: 'MAKEUP_PROMOTED',
        summary:
          `${notice.student.name} · Recuperación confirmada automáticamente: ${date.toISOString().slice(0, 10)} · ${slot.name}`.slice(
            0,
            400,
          ),
      },
    });
  }
}

export async function promoteSlotMakeups(
  tx: Prisma.TransactionClient,
  dojoId: string,
  slotId: string,
  actorId: string | null,
) {
  const sessions = await tx.absenceNotice.findMany({
    where: {
      dojoId,
      makeupSlotId: slotId,
      status: 'JUSTIFIED',
      makeupStatus: 'WAITLISTED',
      makeupDate: { gte: new Date(nowInChile().date) },
    },
    distinct: ['makeupDate'],
    select: { makeupDate: true },
  });
  for (const session of sessions)
    if (session.makeupDate)
      await promoteMakeups(tx, dojoId, slotId, session.makeupDate, actorId);
}
