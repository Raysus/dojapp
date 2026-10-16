export const APP_NAME = 'Dojirapp'
export const APP_TAGLINE = 'Tu escuela en una app'
export const APP_DESCRIPTOR =
  'Inscripciones, portal familiar, bandeja del profesor y preparación de clases y exámenes sin conexión.'

/** Legal entity — keep out of UI until the company is public. */
export const COMPANY_NAME = 'Dozai'

/** Official palette. Dark surfaces use `gold`; paper surfaces use `goldOnPaper`. */
export const BRAND_COLOR = {
  ink: '#070806',
  gi: '#f3efe6',
  gold: '#e0b45a',
  goldOnPaper: '#b8893a',
  strike: '#c4452d',
  tatami: '#2f5d38',
  paper: '#f7f4ee',
} as const

export const BRAND_TYPE = {
  display: 'Oswald',
  sans: 'Sora',
} as const

export const BRAND_VOICE = {
  we: [
    'Frases cortas. Español de Chile. Se habla al profesor de tú.',
    'El producto es la escuela: lista, clase, examen, archivo y caja.',
    'Sirve para cualquier arte marcial. El grado se llama como lo llame el estilo.',
    'La cinta y su numeración son el mismo tramo. El alumno ve lo suyo.',
  ],
  weDont: [
    'No se menciona la empresa detrás del producto.',
    'No se vende lo que la app no hace.',
    'No se asume un solo arte ni se usa su jerga como si fuera de todos.',
  ],
} as const

export function formatClp(cents: number) {
  return new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
  }).format(cents)
}

export function formatPlanPrice(priceCents: number, requiresQuote: boolean) {
  if (requiresQuote) return 'A convenir'
  if (priceCents === 0) return 'Sin costo'
  return `${formatClp(priceCents)} / mes, IVA incl.`
}

export function formatSeatCap(cap: number | null | undefined) {
  if (cap == null) return 'Alumnos ilimitados · varias sedes'
  return `Hasta ${cap} alumnos en lista`
}

type PlanChoice = { slug: string; priceCents: number; requiresQuote: boolean }

export function planHref(plan: PlanChoice) {
  return plan.requiresQuote ? `/planes?plan=${plan.slug}#plan-lead` : `/crear-escuela?plan=${plan.slug}`
}

export function planCta(plan: PlanChoice) {
  if (plan.requiresQuote) return 'Pedir cotización'
  return plan.priceCents === 0 ? 'Empezar sin costo' : 'Elegir este plan'
}
