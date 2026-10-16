/** The current three groups. Historical kinds remain in ConsentRecord unchanged. */
export const CONSENT_KINDS = [
  'PARTICIPATION',
  'RISK_ACK',
  'IMAGE_USE',
] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];
export const REQUIRED_CONSENTS: readonly ConsentKind[] = [
  'PARTICIPATION',
  'RISK_ACK',
];
export const CONSENT_VERSION = '2026-10-16-family-v1';
export const CONSENT_VERSIONS: Record<ConsentKind, string> = {
  PARTICIPATION: CONSENT_VERSION,
  RISK_ACK: CONSENT_VERSION,
  IMAGE_USE: CONSENT_VERSION,
};
export const CONSENT_SOURCE = {
  SELF: 'SELF',
  STAFF: 'STAFF',
  GUARDIAN: 'GUARDIAN',
} as const;
export const CONSENT_CATALOG = [
  {
    kind: 'PARTICIPATION',
    title: 'Participación en el dojo',
    label: 'Participación',
    required: true,
    summary:
      'Obligatoria para incorporarse y participar en las actividades habituales del dojo.',
    body: [
      'Acepto las condiciones de participación y las normas de convivencia y seguridad de la escuela para mí o para el alumno a mi cargo.',
      'Me comprometo a seguir las indicaciones del profesor, respetar a los demás participantes y mantener actualizados los datos del responsable y contacto de emergencia.',
      'Los avisos necesarios para organizar las clases, exámenes y pagos estarán disponibles en Dojirapp. Las salidas y actividades extraordinarias se confirmarán por separado cuando corresponda.',
      'Si no acepto o retiro esta autorización, la matrícula no estará habilitada para participar. El historial del alumno se conserva.',
    ],
  },
  {
    kind: 'RISK_ACK',
    title: 'Lesiones y riesgos de la práctica',
    label: 'Lesiones',
    required: true,
    summary:
      'Obligatoria: conocer los riesgos e informar restricciones relevantes para una práctica segura.',
    body: [
      'Declaro conocer que la práctica de artes marciales implica contacto físico y riesgo de lesiones, y que seguiré las indicaciones de seguridad del profesor.',
      'Me comprometo a informar las lesiones, restricciones o condiciones de salud relevantes para adaptar la práctica. Tener una lesión no impide por sí solo solicitar la inscripción.',
      'Autorizo a la escuela a registrar únicamente lo necesario para entrenar con seguridad, junto a un contacto de emergencia. Esta información estará disponible para el profesor y los instructores autorizados, también en la lista del tatami. Puedo pedir verla, corregirla o borrarla.',
      'Esta declaración no exime a la escuela de sus deberes de cuidado ni de la responsabilidad que establezca la ley.',
      'Si no acepto o retiro esta autorización, el alumno no estará habilitado para participar.',
    ],
  },
  {
    kind: 'IMAGE_USE',
    title: 'Fotografía y uso de imagen',
    label: 'Imagen',
    required: false,
    summary:
      'Opcional. Rechazarla o cambiarla no afecta la matrícula ni la participación.',
    body: [
      'Autorizo captar fotografías y videos del alumno durante clases, exámenes y actividades para corrección técnica, canales internos y difusión de la escuela en su sitio web y redes sociales.',
      'No se publicarán datos de contacto, colegio o domicilio del alumno.',
      'Puedo aceptar, rechazar o retirar esta autorización en cualquier momento desde Mi perfil o Mi familia → Autorizaciones, sin afectar la matrícula.',
      'Al retirarla, la escuela dejará de captar y publicar material nuevo del alumno y gestionará el retiro del material en los canales que controle. No puede garantizar eliminar copias realizadas por terceros.',
    ],
  },
] as const;
export function consentText(kind: ConsentKind) {
  const item = CONSENT_CATALOG.find((item) => item.kind === kind)!;
  return [item.title, ...item.body].join('\n\n');
}
