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

export const CONSENTS_UPDATED = '2 de octubre de 2026'

export const CONSENT_CATALOG: ConsentDefinition[] = [
  {
    kind: 'IMAGE_INTERNAL',
    title: 'Imagen en canales internos de la escuela',
    label: 'Imagen interna',
    summary:
      'Fotos y videos de clases compartidos solo con alumnos, familias y staff (grupos de la escuela, Dojirapp).',
    body: [
      'Autorizo a la escuela a captar fotografías y videos en clases, exámenes y actividades, y a compartirlos solo en canales internos (grupos de la escuela, Dojirapp) con alumnos, apoderados y staff.',
      'No se usarán con fines comerciales ni se publicarán en redes abiertas sin la autorización de “Publicación en redes sociales y sitio web”.',
      'Puedo revocar esta autorización en cualquier momento: la escuela dejará de compartir material nuevo y retirará lo publicado en los canales que controle.',
    ],
  },
  {
    kind: 'IMAGE_PUBLIC',
    title: 'Publicación en redes sociales y sitio web',
    label: 'Redes / web',
    summary:
      'Aparecer en fotos o videos publicados en redes de la escuela (Instagram, Facebook, YouTube) y en su sitio web.',
    body: [
      'Autorizo la publicación de mi imagen (o la del alumno a mi cargo) en redes sociales, sitio web y material de difusión de la escuela o de su organización.',
      'No se publicarán datos de contacto, colegio, domicilio ni otros datos que permitan ubicar al alumno. En menores se evitará etiquetar o nombrar sin necesidad.',
      'Si revoco, la escuela retirará las publicaciones que controle en un plazo razonable (objetivo: 10 días hábiles). No puede garantizar la eliminación de copias hechas por terceros.',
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
      'El material lo ven solo el alumno, su tutor/a, el staff de la escuela y los examinadores. No se publica sin la autorización de publicación.',
      'Se conserva mientras sea útil para el seguimiento del alumno o hasta que pida eliminarlo.',
    ],
  },
  {
    kind: 'COMMUNICATIONS',
    title: 'Avisos y comunicaciones de la escuela',
    label: 'Avisos',
    summary: 'Recibir avisos de clases, eventos, exámenes y pagos por WhatsApp, correo o la app.',
    body: [
      'Autorizo a la escuela a contactarme por WhatsApp, correo o notificaciones de la app para avisos de clases, suspensiones, eventos, exámenes y recordatorios administrativos.',
      'No se enviará publicidad de terceros ni se cederán mis datos de contacto.',
      'Si no autorizo, deberé informarme por los canales generales de la escuela.',
    ],
  },
  {
    kind: 'COMPETITIONS',
    title: 'Torneos, seminarios y salidas',
    label: 'Torneos',
    summary:
      'Participar en torneos, seminarios y actividades fuera de la escuela, compartiendo solo los datos necesarios para inscribirse.',
    body: [
      'Autorizo la participación en torneos, seminarios, campeonatos y actividades fuera del recinto habitual, cuando el alumno se inscriba o lo acuerde con el profesor.',
      'Autorizo compartir con el organizador solo los datos necesarios para la inscripción: nombre, edad o categoría, grado y escuela.',
      'En menores, cada salida se confirmará igualmente con el tutor/a (fecha, lugar y traslado).',
    ],
  },
  {
    kind: 'RISK_ACK',
    title: 'Declaración de riesgos y aptitud física',
    label: 'Riesgos',
    summary:
      'Conozco los riesgos propios de las artes marciales, informaré al profesor condiciones de salud relevantes y autorizo que la escuela las anote en mi ficha.',
    body: [
      'Declaro conocer que la práctica de artes marciales implica contacto físico y riesgo de lesiones, y que seguiré las indicaciones de seguridad del profesor.',
      'Me comprometo a informar al profesor las condiciones de salud que puedan afectar la práctica.',
      'Autorizo a la escuela a anotar en la ficha del alumno en Dojirapp lo que le informe y sea necesario para entrenar con seguridad (por ejemplo, una lesión o un inhalador), junto a un contacto de emergencia. Solo lo ven el profesor y los instructores, también en la lista del tatami. Puedo pedir verlo, corregirlo o borrarlo.',
      'Esta declaración no exime a la escuela de sus deberes de cuidado ni de la responsabilidad que establezca la ley.',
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
