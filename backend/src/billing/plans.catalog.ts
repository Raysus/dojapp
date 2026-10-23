export const DEFAULT_PLAN_SLUG = 'dojo';

/** Costo mensual del VPS de producción (CLP). No mostrar en UI. */
export const SERVER_COST_CLP = 19_000;
/** Tarifa NIC Chile de un .cl por 1 año. No mostrar en UI. */
export const NIC_DOMAIN_YEAR_CLP = 9_990;
/** Piso interno, sin IVA. No mostrar en UI. */
export const INFRA_FLOOR_CLP = 20_900;
const IVA_RATE = 0.19;

/** Net price plus 19% IVA, rounded up to the next amount ending in 900. */
export function priceWithIva(netClp: number): number {
  const gross = Math.ceil(netClp * (1 + IVA_RATE));
  const base = Math.floor(gross / 1000) * 1000;
  const closed = base + 900;
  return closed >= gross ? closed : base + 1_900;
}

/** Server-enforced capabilities (marketing copy in `features` is not authoritative). */
export type PlanCapability = 'exam_readiness_stats' | 'multi_dojo';

export const PLAN_CAPABILITIES: Record<string, readonly PlanCapability[]> = {
  dojo: [],
  escuela: [],
  honbu: ['exam_readiness_stats'],
  organizacion: ['exam_readiness_stats', 'multi_dojo'],
};

export function planHasCapability(
  slug: string | null | undefined,
  capability: PlanCapability,
): boolean {
  if (!slug) return false;
  return (PLAN_CAPABILITIES[slug] ?? []).includes(capability);
}

export const SHARED_PLAN_FEATURES = [
  'Lista de alumnos con su ficha',
  'Asistencia por clase, también sin señal',
  'Requisitos por grado, examen y diploma',
  'Material por grado: videos, PDF y más',
  'Cuenta para los apoderados',
  'Torneos, eventos y libreta de budo',
  'Mensualidades con planes y convenios',
];

export const BILLING_PLANS = [
  {
    id: 'plan-dojo',
    slug: 'dojo',
    name: 'Hajime',
    description: 'Para probar Dojirapp con un grupo chico, sin costo.',
    maxActiveStudents: 10,
    priceCents: 0,
    requiresQuote: false,
    highlighted: false,
    sortOrder: 1,
    features: SHARED_PLAN_FEATURES,
  },
  {
    id: 'plan-escuela',
    slug: 'escuela',
    name: 'Escuela',
    description: 'Para una escuela que ya está funcionando.',
    maxActiveStudents: 35,
    priceCents: priceWithIva(INFRA_FLOOR_CLP),
    requiresQuote: false,
    highlighted: true,
    sortOrder: 2,
    features: SHARED_PLAN_FEATURES,
  },
  {
    id: 'plan-honbu',
    slug: 'honbu',
    name: 'Honbu',
    description:
      'Para escuelas grandes. Suma quién está listo para rendir examen.',
    maxActiveStudents: 100,
    priceCents: priceWithIva(34_900),
    requiresQuote: false,
    highlighted: false,
    sortOrder: 3,
    features: [...SHARED_PLAN_FEATURES, 'Quién está listo para rendir examen'],
  },
  {
    id: 'plan-organizacion',
    slug: 'organizacion',
    name: 'Red',
    description:
      'Para asociaciones o escuelas con varias sedes. Cupo y acompañamiento a la medida.',
    maxActiveStudents: null as number | null,
    priceCents: 0,
    requiresQuote: true,
    highlighted: false,
    sortOrder: 4,
    features: [
      ...SHARED_PLAN_FEATURES,
      'Quién está listo para rendir examen',
      'Varias sedes en una misma cuenta',
      'Te ayudamos a ponerla en marcha',
    ],
  },
] as const;

export function isAtStudentCap(used: number, cap: number | null | undefined) {
  if (cap == null) return false;
  return used >= cap;
}

export function approachingStudentCap(
  used: number,
  cap: number | null | undefined,
) {
  if (cap == null || cap <= 0) return false;
  return used / cap >= 0.8 && used < cap;
}
