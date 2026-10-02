export const DEFAULT_PLAN_SLUG = 'dojo'

/** Costo mensual del VPS de producción (CLP). No mostrar en UI. */
export const SERVER_COST_CLP = 19_000
/** Tarifa NIC Chile de un .cl por 1 año. No mostrar en UI. */
export const NIC_DOMAIN_YEAR_CLP = 9_990
/** Piso interno redondeado. No mostrar en UI. */
export const INFRA_FLOOR_CLP = 20_900

/** Server-enforced capabilities (marketing copy in `features` is not authoritative). */
export type PlanCapability = 'exam_readiness_stats' | 'multi_dojo'

export const PLAN_CAPABILITIES: Record<string, readonly PlanCapability[]> = {
  dojo: [],
  escuela: [],
  honbu: ['exam_readiness_stats'],
  organizacion: ['exam_readiness_stats', 'multi_dojo'],
}

export function planHasCapability(
  slug: string | null | undefined,
  capability: PlanCapability,
): boolean {
  if (!slug) return false
  return (PLAN_CAPABILITIES[slug] ?? []).includes(capability)
}

export const SHARED_PLAN_FEATURES = [
  'Lista de alumnos y ficha de la escuela',
  'Horario y asistencia por clase, también sin señal',
  'Requisitos por grado, examen y diploma con folio',
  'Contenido del estilo: global y por grado',
  'Cuenta de apoderado para las familias',
  'Torneos, eventos y libreta de budo',
  'Caja y mensualidades con planes y convenios',
]

export const BILLING_PLANS = [
  {
    id: 'plan-dojo',
    slug: 'dojo',
    name: 'Hajime',
    description: 'Para abrir la lista y probar el flujo con un grupo chico.',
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
    description: 'Una escuela en operación: clases, archivo y caja al día.',
    maxActiveStudents: 35,
    priceCents: INFRA_FLOOR_CLP,
    requiresQuote: false,
    highlighted: true,
    sortOrder: 2,
    features: SHARED_PLAN_FEATURES,
  },
  {
    id: 'plan-honbu',
    slug: 'honbu',
    name: 'Honbu',
    description: 'Para escuelas con más alumnos, estadísticas de examen y el mismo control de la sede.',
    maxActiveStudents: 100,
    priceCents: 34_900,
    requiresQuote: false,
    highlighted: false,
    sortOrder: 3,
    features: [
      ...SHARED_PLAN_FEATURES,
      'Estadísticas de listo para examen',
    ],
  },
  {
    id: 'plan-organizacion',
    slug: 'organizacion',
    name: 'Red',
    description: 'Asociaciones o varias sedes. Cupo y acompañamiento a medida.',
    maxActiveStudents: null as number | null,
    priceCents: 0,
    requiresQuote: true,
    highlighted: false,
    sortOrder: 4,
    features: [
      ...SHARED_PLAN_FEATURES,
      'Estadísticas de listo para examen',
      'Varias sedes en una misma cuenta',
      'Acompañamiento de implementación',
    ],
  },
] as const

export function isAtStudentCap(used: number, cap: number | null | undefined) {
  if (cap == null) return false
  return used >= cap
}

export function approachingStudentCap(used: number, cap: number | null | undefined) {
  if (cap == null || cap <= 0) return false
  return used / cap >= 0.8 && used < cap
}
