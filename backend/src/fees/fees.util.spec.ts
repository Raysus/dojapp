import { FeeAgreementMode } from '@prisma/client';
import {
  agreementLabel,
  chileMonth,
  dueDate,
  monthlyAmount,
  nextMonth,
  periodLabel,
} from './fees.util';

describe('fees.util', () => {
  it('uses the plan price when there is no agreement', () => {
    expect(monthlyAmount(30000)).toBe(30000);
    expect(monthlyAmount(null)).toBeNull();
  });

  it('applies percent and amount discounts without going below zero', () => {
    expect(
      monthlyAmount(30000, { mode: FeeAgreementMode.PERCENT_OFF, value: 20 }),
    ).toBe(24000);
    expect(
      monthlyAmount(30000, { mode: FeeAgreementMode.PERCENT_OFF, value: 100 }),
    ).toBe(0);
    expect(
      monthlyAmount(30000, { mode: FeeAgreementMode.AMOUNT_OFF, value: 5000 }),
    ).toBe(25000);
    expect(
      monthlyAmount(3000, { mode: FeeAgreementMode.AMOUNT_OFF, value: 5000 }),
    ).toBe(0);
  });

  it('lets a fixed-price agreement stand without a plan', () => {
    expect(
      monthlyAmount(null, { mode: FeeAgreementMode.FIXED_PRICE, value: 18000 }),
    ).toBe(18000);
    expect(
      monthlyAmount(30000, {
        mode: FeeAgreementMode.FIXED_PRICE,
        value: 18000,
      }),
    ).toBe(18000);
  });

  it('describes agreements in plain Spanish', () => {
    expect(
      agreementLabel({ mode: FeeAgreementMode.PERCENT_OFF, value: 15 }),
    ).toBe('15% de descuento');
    expect(
      agreementLabel({ mode: FeeAgreementMode.FIXED_PRICE, value: 18000 }),
    ).toBe('Precio fijo $18.000');
  });

  it('clamps the due day to short months', () => {
    expect(dueDate('2027-02', 31).toISOString().slice(0, 10)).toBe(
      '2027-02-28',
    );
    expect(dueDate('2026-10', 5).toISOString().slice(0, 10)).toBe('2026-10-05');
  });

  it('turns the month at midnight in Chile', () => {
    expect(chileMonth(new Date('2026-11-01T02:00:00Z'))).toBe('2026-10');
    expect(chileMonth(new Date('2026-11-01T04:00:00Z'))).toBe('2026-11');
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(periodLabel('2026-10')).toBe('octubre 2026');
  });
});
