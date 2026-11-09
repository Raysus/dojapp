import {
  approachingStudentCap,
  BILLING_PLANS,
  INFRA_FLOOR_CLP,
  priceWithIva,
  NIC_DOMAIN_YEAR_CLP,
  SERVER_COST_CLP,
  isAtStudentCap,
  planHasCapability,
  SHARED_PLAN_FEATURES,
} from './plans.catalog';

describe('plan seat caps', () => {
  it('publishes paid plans with IVA, rounded to a closed price', () => {
    const escuela = BILLING_PLANS.find((plan) => plan.slug === 'escuela');
    const honbu = BILLING_PLANS.find((plan) => plan.slug === 'honbu');
    expect(escuela?.name).toBe('Escuela');
    expect(escuela?.priceCents).toBe(24_900);
    expect(honbu?.priceCents).toBe(32_900);
    expect(BILLING_PLANS.map((plan) => plan.maxActiveStudents)).toEqual([
      10,
      35,
      100,
      null,
    ]);
    expect(priceWithIva(INFRA_FLOOR_CLP)).toBe(24_900);
    expect(INFRA_FLOOR_CLP).toBeGreaterThanOrEqual(
      SERVER_COST_CLP + Math.ceil(NIC_DOMAIN_YEAR_CLP / 12),
    );
    expect(escuela?.highlighted).toBe(true);
  });

  it('includes events and guardians in every published plan', () => {
    expect(SHARED_PLAN_FEATURES).toContain(
      'Torneos, eventos y libreta de budo',
    );
    expect(SHARED_PLAN_FEATURES).toContain('Cuenta para los apoderados');
  });

  it('names the mid-size plan Honbu', () => {
    const honbu = BILLING_PLANS.find((plan) => plan.slug === 'honbu');
    expect(honbu?.name).toBe('Honbu');
  });

  it('treats a missing cap as unlimited', () => {
    expect(isAtStudentCap(999, null)).toBe(false);
    expect(approachingStudentCap(999, null)).toBe(false);
  });

  it('blocks at the published seat limit', () => {
    expect(isAtStudentCap(15, 15)).toBe(true);
    expect(isAtStudentCap(14, 15)).toBe(false);
  });

  it('warns from 80% occupancy', () => {
    expect(approachingStudentCap(12, 15)).toBe(true);
    expect(approachingStudentCap(11, 15)).toBe(false);
    expect(approachingStudentCap(15, 15)).toBe(false);
  });

  it('gates exam readiness by plan slug', () => {
    expect(planHasCapability('dojo', 'exam_readiness_stats')).toBe(false);
    expect(planHasCapability('escuela', 'exam_readiness_stats')).toBe(false);
    expect(planHasCapability('honbu', 'exam_readiness_stats')).toBe(true);
    expect(planHasCapability('organizacion', 'exam_readiness_stats')).toBe(
      true,
    );
    expect(planHasCapability('organizacion', 'multi_dojo')).toBe(true);
    expect(planHasCapability(undefined, 'exam_readiness_stats')).toBe(false);
  });
});
