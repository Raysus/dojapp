/** Contacto y textos legales — Ley 21.719 / 19.628 (Chile). */
export const PRIVACY_EMAIL =
  (import.meta.env.VITE_PRIVACY_EMAIL as string | undefined)?.trim() ||
  'ra.guti.el@gmail.com'

export const LEGAL = {
  privacyEmail: PRIVACY_EMAIL,
  /** Operador del producto SaaS (responsable de cuentas, planes y plataforma). */
  platformController: 'Operador de Dojirapp',
  country: 'Chile',
  laws: 'Ley N° 21.719 sobre protección de datos personales y Ley N° 19.628',
  agency: 'Agencia de Protección de Datos Personales (cuando opere)',
  updatedAt: '26 de septiembre de 2026',
  retentionAccountMonths: 24,
  retentionLeadMonths: 24,
  retentionLogMonths: 12,
  responseDays: 30,
} as const

export const PRIVACY_RIGHTS = [
  { id: 'acceso', label: 'Acceso' },
  { id: 'rectificacion', label: 'Rectificación' },
  { id: 'cancelacion', label: 'Cancelación / eliminación' },
  { id: 'oposicion', label: 'Oposición' },
  { id: 'portabilidad', label: 'Portabilidad' },
  { id: 'limitacion', label: 'Limitación del tratamiento' },
  { id: 'otro', label: 'Otro / consulta' },
] as const

export type PrivacyRightId = (typeof PRIVACY_RIGHTS)[number]['id']
