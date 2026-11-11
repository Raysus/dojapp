import type { Attendance, Prisma } from '@prisma/client';
import { validDay } from '../school-management/continuity-access';
import { nowInChile } from '../schedule/schedule.util';

/** Called under the school lock, in the same transaction as the saved attendance. */
export async function updateClassPassUse(
  tx: Prisma.TransactionClient,
  previous: Pick<Attendance, 'present'> | null,
  saved: Pick<Attendance, 'id' | 'present' | 'dojoId' | 'userId'>,
  date: string,
) {
  if (Boolean(previous?.present) === saved.present) return;
  if (!saved.present) {
    await tx.classPassUse.deleteMany({ where: { attendanceId: saved.id } });
    return;
  }
  if (date > nowInChile().date) return;
  const day = validDay(date);
  const passes = await tx.classPass.findMany({
    where: {
      dojoId: saved.dojoId,
      studentId: saved.userId,
      revokedAt: null,
      startsOn: { lte: day },
      endsOn: { gte: day },
    },
    orderBy: [{ endsOn: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, sessions: true, _count: { select: { uses: true } } },
  });
  const pass = passes.find((row) => row._count.uses < row.sessions);
  if (pass) {
    await tx.classPassUse.create({
      data: { passId: pass.id, attendanceId: saved.id },
    });
  }
}
