import { MakeupStatus, Prisma } from '@prisma/client';

type State = {
  id: string;
  makeupDate: Date | null;
  makeupSlotId: string | null;
  makeupStatus: MakeupStatus;
};
/** Written in the same transaction as the reservation; rolled-back changes never send notices. */
export async function queueMakeupNotification(
  tx: Prisma.TransactionClient,
  before: State,
  after: State,
) {
  if (
    !after.makeupDate ||
    !after.makeupSlotId ||
    !['CONFIRMED', 'WAITLISTED', 'CANCELLED'].includes(after.makeupStatus)
  )
    return;
  if (
    before.makeupStatus === after.makeupStatus &&
    before.makeupDate?.getTime() === after.makeupDate.getTime() &&
    before.makeupSlotId === after.makeupSlotId
  )
    return;
  const { makeupNoticeVersion } = await tx.absenceNotice.update({
    where: { id: after.id },
    data: { makeupNoticeVersion: { increment: 1 } },
    select: { makeupNoticeVersion: true },
  });
  await tx.makeupNotification.create({
    data: {
      noticeId: after.id,
      version: makeupNoticeVersion,
      state: after.makeupStatus,
      makeupDate: after.makeupDate,
      makeupSlotId: after.makeupSlotId,
    },
  });
}
