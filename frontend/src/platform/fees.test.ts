import { describe, expect, it } from 'vitest';
import { pendingDue } from './fees';
import type { MyFee } from '../services/fees.service';

const due = (period: string, status: 'PENDING' | 'PAID') => ({
  id: period,
  period,
  label: period,
  amountCents: 30000,
  status,
  dueOn: `${period}-05`,
  overdue: false,
});

describe('pendingDue', () => {
  it('returns the oldest unpaid month', () => {
    const fee = {
      dues: [due('2026-12', 'PENDING'), due('2026-11', 'PENDING'), due('2026-10', 'PAID')],
    } as MyFee;
    expect(pendingDue(fee)?.period).toBe('2026-11');
  });

  it('returns null when everything is paid', () => {
    expect(pendingDue({ dues: [due('2026-10', 'PAID')] } as MyFee)).toBeNull();
  });
});
