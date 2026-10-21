import { Prisma } from '@prisma/client';
/** Caller holds the ClassSlot lock when allocating seats. */
export function trialSeats(
  db: Prisma.TransactionClient,
  dojoId: string,
  slotId: string,
  date: Date,
) {
  return db.enrollmentRequest.count({
    where: {
      dojoId,
      status: 'PENDING_REVIEW',
      verifiedAt: { not: null },
      trialReservedAt: { not: null },
      trialSlotId: slotId,
      trialDate: date,
    },
  });
}
