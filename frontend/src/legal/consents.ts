/** Keep kinds/versions in sync with backend/src/consents/consents.catalog.ts */
export type ConsentKind =
  | 'IMAGE_INTERNAL'
  | 'IMAGE_PUBLIC'
  | 'VIDEO_TRAINING'
  | 'COMMUNICATIONS'
  | 'COMPETITIONS'
  | 'RISK_ACK'

export type ConsentDefinition = {
  kind: ConsentKind
  title: string
  /** Column header in the sensei matrix. */
  label: string
  summary: string
  body: string[]
}

export const CONSENTS_UPDATED = '28 de septiembre de 2026'

export const CONSENT_CATALOG: ConsentDefinition[] = [
  {
    kind: 'IMAGE_INTERNAL',
    title: 'Imagen en canales internos del dojo',
    label: 'Imagen interna',
    summary:
      'Fotos y videos de clases compartidos solo con alumnos, familias y staff (grupos del dojo, Dojirapp).',
    body: [
      'Autorizo al dojo a captar fotografías y videos en clases, exámenes y actividades, y a compartirlos solo en canales internos (grupos del dojo, Dojirapp) con alumnos, apoderados y staff.',
      'No se usarán con fines comerciales ni se publicarán en redes abiertas sin la autorización de “Publicación en redes sociales y sitio web”.',
      'Puedo revocar esta autorización en cualquier momento: el dojo dejará de compartir material nuevo y retirará lo publicado en los canales que controle.',
    ],
  },
  {
    kind: 'IMAGE_PUBLIC',
    title: 'Publicación en redes sociales y sitio web',
    label: 'Redes / web',
    summary:
      'Aparecer en fotos o videos publicados en redes del dojo (Instagram, Facebook, YouTube) y en su sitio web.',
    body: [
      'Autorizo la publicación de mi imagen (o la del alumno a mi cargo) en redes sociales, sitio web y material de difusión del dojo o de su organización.',
      'No se publicarán datos de contacto, colegio, domicilio ni otros datos que permitan ubicar al alumno. En menores se evitará etiquetar o nombrar sin necesidad.',
      'Si revoco, el dojo retirará las publicaciones que controle en un plazo razonable (objetivo: 10 días hábiles). No puede garantizar la eliminación de copias hechas por terceros.',
    ],
  },
  {
    kind: 'VIDEO_TRAINING',
    title: 'Grabación para corrección técnica y exámenes',
    label: 'Video técnico',
    summary:
      'Grabar ejecuciones (técnica, formas, combate, exámenes) para corregir técnica o respaldar evaluaciones de grado.',
    body: [
      'Autorizo grabar mis ejecuciones con fines pedagógicos: corrección técnica, revisión de exámenes y respaldo de evaluaciones de grado.',
      'El material lo ven solo el alumno, su tutor/a, el staff del dojo y los examinadores. No se publica sin la autorización de publicación.',
      'Se conserva mientras sea útil para el seguimiento del alumno o hasta que pida eliminarlo.',
    ],
  },
  {
    kind: 'COMMUNICATIONS',
    title: 'Avisos y comunicaciones del dojo',
    label: 'Avisos',
    summary: 'Recibir avisos de clases, eventos, exámenes y pagos por WhatsApp, correo o la app.',
    body: [
      'Autorizo al dojo a contactarme por WhatsApp, correo o notificaciones de la app para avisos de clases, suspensiones, eventos, exámenes y recordatorios administrativos.',
      'No se enviará publicidad de terceros ni se cederán mis datos de contacto.',
      'Si no autorizo, deberé informarme por los canales generales del dojo.',
    ],
  },
  {
    kind: 'COMPETITIONS',
    title: 'Torneos, seminarios y salidas',
    label: 'Torneos',
    summary:
      'Participar en torneos, seminarios y actividades fuera del dojo, compartiendo solo los datos necesarios para inscribirse.',
    body: [
      'Autorizo la participación en torneos, seminarios, campeonatos y actividades fuera del recinto habitual, cuando el alumno se inscriba o lo acuerde con el sensei.',
      'Autorizo compartir con el organizador solo los datos necesarios para la inscripción: nombre, edad o categoría, grado y dojo.',
      'En menores, cada salida se confirmará igualmente con el tutor/a (fecha, lugar y traslado).',
    ],
  },
  {
    kind: 'RISK_ACK',
    title: 'Declaración de riesgos y aptitud física',
    label: 'Riesgos',
    summary:
      'Conozco los riesgos propios de las artes marciales e informaré al sensei condiciones de salud relevantes.',
    body: [
      'Declaro conocer que la práctica de artes marciales implica contacto físico y riesgo de lesiones, y que seguiré las indicaciones de seguridad del sensei.',
      'Me comprometo a informar directamente al sensei las condiciones de salud que puedan afectar la práctica. Dojirapp no almacena diagnósticos.',
      'Esta declaración no exime al dojo de sus deberes de cuidado ni de la responsabilidad que establezca la ley.',
    ],
  },
]

export const CONSENT_BY_KIND = Object.fromEntries(
  CONSENT_CATALOG.map(c => [c.kind, c]),
) as Record<ConsentKind, ConsentDefinition>

export const CONSENT_STATE_LABEL = {
  GRANTED: 'Acepta',
  DENIED: 'No acepta',
  PENDING: 'Sin respuesta',
  STALE: 'Desactualizada',
} as const
