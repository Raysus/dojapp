/** Contacto y textos legales — Ley 21.719 / 19.628 (Chile). */
export const PRIVACY_EMAIL =
  (import.meta.env.VITE_PRIVACY_EMAIL as string | undefined)?.trim() ||
  'privacidad@dojirapp.cl'

export const CONTACT_EMAIL =
  (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() ||
  'contacto@dojirapp.cl'

/** Nombre civil completo del responsable (persona natural). Sobrescribible por env. */
export const CONTROLLER_NAME =
  (import.meta.env.VITE_CONTROLLER_NAME as string | undefined)?.trim() ||
  'Raúl Antonio Gutiérrez Elgueta'

export const LEGAL = {
  privacyEmail: PRIVACY_EMAIL,
  contactEmail: CONTACT_EMAIL,
  /** Etiqueta corta en UI. */
  platformController: 'Operador de Dojirapp',
  /** Identificación formal del responsable de la plataforma. */
  controllerName: CONTROLLER_NAME,
  /** Sin sociedad constituida: persona natural. Si formas SpA/Ltda., cambia esto. */
  controllerKind: 'persona natural' as const,
  controllerRut: '18.194.675-K',
  country: 'Chile',
  laws: 'Ley N° 21.719 sobre protección de datos personales y Ley N° 19.628',
  agency: 'Agencia de Protección de Datos Personales (cuando opere)',
  updatedAt: '7 de octubre de 2026',
  retentionAccountMonths: 24,
  retentionLeadMonths: 24,
  retentionDemoLeadMonths: 12,
  retentionLogMonths: 12,
  retentionAccessLogDays: 30,
  retentionBackupServerDays: 60,
  retentionBackupMailMonths: 12,
  responseDays: 30,
  /** Versión del acuerdo escuela ↔ encargado (bump al cambiar texto material). */
  processorAgreementVersion: '2026-09-30',
  subProcessors:
    'Hosting VPS, Cloudflare (CDN/DNS/TLS, protección del sitio y reenvío de correo), Resend (envío de correos transaccionales y de respaldos), Google (custodia de copias de respaldo cifradas) y Mercado Pago (pago de mensualidades en línea, solo si la escuela lo activa)',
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
