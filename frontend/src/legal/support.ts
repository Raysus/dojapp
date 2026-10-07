import { LEGAL } from './constants'

/** Compromisos de soporte publicados en /soporte. Cambiarlos es cambiar lo que prometemos. */
export const SUPPORT = {
  email: LEGAL.contactEmail,
  hours: 'Lunes a viernes, de 9:00 a 18:00 (hora de Chile), sin contar festivos',
  responseByPlan: [
    { slug: 'dojo', plan: 'Hajime', time: '3 días hábiles' },
    { slug: 'escuela', plan: 'Escuela', time: '1 día hábil' },
    { slug: 'honbu', plan: 'Honbu', time: '8 horas hábiles' },
    { slug: 'organizacion', plan: 'Red', time: '4 horas hábiles' },
  ],
  outageResponse: '4 horas hábiles',
  uptimeTarget: '99,5%',
  updatedAt: '7 de octubre de 2026',
}
