import { LEGAL } from './constants'

/** Texto del acuerdo dojo (responsable) ↔ Dojirapp (encargado). Versión = LEGAL.processorAgreementVersion */
export function getProcessorAgreementSections() {
  return [
    {
      title: 'Partes',
      body: [
        `Encargado (plataforma): ${LEGAL.controllerName}, ${LEGAL.controllerKind}, RUT ${LEGAL.controllerRut}, Chile. Contacto privacidad: ${LEGAL.privacyEmail}.`,
        'Responsable (escuela): el profesor, instructor u organización que gestiona alumnos en Dojirapp, identificado por su cuenta y escuela(s) en la plataforma.',
      ],
    },
    {
      title: 'Objeto',
      body: [
        'El Encargado presta Dojirapp (cuentas, asistencia, grados, contenidos, examen, eventos, caja interna y planes) para que el Responsable gestione su escuela.',
      ],
    },
    {
      title: 'Roles',
      body: [
        'La escuela es responsable del tratamiento de datos de alumnos, tutores y staff que carga o genera en la plataforma.',
        'Dojirapp actúa como encargado técnico: aloja, procesa y resguarda esos datos solo para prestar el servicio.',
        'Dojirapp es responsable propio de: cuentas de plataforma, autenticación, leads de planes, solicitudes ARCO de la plataforma y logs de infraestructura.',
      ],
    },
    {
      title: 'Instrucciones',
      body: [
        'El Encargado tratará los datos solo según este acuerdo, la política de privacidad publicada, las funciones del producto y las instrucciones del Responsable (bajas, exportaciones, etc.).',
        'No usará datos de alumnos de la escuela para marketing propio ni los cederá salvo subencargados necesarios bajo confidencialidad equivalente.',
      ],
    },
    {
      title: 'Seguridad y menores',
      body: [
        'Medidas mínimas del Encargado: HTTPS, control de acceso por roles, hashing de contraseñas, verificación en dos pasos disponible para cada cuenta, respaldos semanales cifrados (AES-256) con plazo de conservación, registro de accesos por 30 días, límite de intentos de inicio de sesión y canal ARCO.',
        'El Responsable no cargará categorías sensibles innecesarias en campos libres.',
        'Si registra menores de 18 años, declara contar con autorización del tutor/a (o marco legal aplicable) antes del alta.',
      ],
    },
    {
      title: 'Subencargados, conservación y brechas',
      body: [
        `Subencargados actuales: ${LEGAL.subProcessors}. Se informarán cambios materiales.`,
        'Al terminar el servicio, el Responsable puede pedir exportación y/o eliminación en plazos razonables, salvo retención legal.',
        'Ante una brecha que afecte datos de la escuela, el Encargado avisará al Responsable sin dilación indebida y cooperará en las notificaciones que correspondan.',
      ],
    },
    {
      title: 'Vigencia',
      body: [
        `La aceptación electrónica de la versión ${LEGAL.processorAgreementVersion} vale como firma del Responsable mientras use Dojirapp o se retengan datos por instrucción legal.`,
      ],
    },
  ] as const
}
