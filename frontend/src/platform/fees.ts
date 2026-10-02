import type { MyFee } from '../services/fees.service';

/** Oldest unpaid monthly fee, which is the one to mention first. */
export function pendingDue(fee: MyFee) {
  return [...fee.dues].reverse().find(due => due.status === 'PENDING') ?? null;
}
