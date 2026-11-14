# Mejoras por retomar

Registro: 30 de octubre de 2026. A solicitud del responsable, estas propuestas
quedan anotadas para una decisión posterior. No constituyen autorización de
implementación ni un compromiso de fecha. Revisar código y producción antes de
retomarlas, porque parte del alcance puede haber cambiado.

## Ampliaciones pendientes o aplazadas

- **Permisos por módulo:** el acceso académico, de finanzas, de documentos y el
  seguimiento de inscripciones se conceden mediante permisos específicos.
  La atención de inscripciones se limita a la escuela elegida y deja la
  decisión de matrícula al profesor responsable. Ver `SCHOOL_MANAGEMENT.md`.
- **Secretaría y tesorería:** excluidas anteriormente por indicación del
  responsable. Requieren una nueva decisión de alcance antes de implementarlas.
- **APK con firma de producción:** aplazada por el responsable; faltan la
  configuración de firma y la transición desde el paquete existente. Consultar
  `MOBILE_DISTRIBUTION.md`.
- **Tuu:** mantener deshabilitado hasta resolver y validar la integración
  externa. Consultar `TUU_PAYMENTS.md`; la evidencia histórica de bloqueo no
  equivale a una nueva comprobación del proveedor.

## Seguimientos operativos

- **Respaldos externos:** comprobar la continuidad de los respaldos diarios y
  su recuperación antes de cerrar el incidente previo. Este registro no afirma
  que exista un fallo nuevo ni autoriza subir respaldos adicionales.
- **GitHub Actions:** revisar el bloqueo por facturación o límite de uso
  detectado en la última entrega y confirmar la recuperación de CI. Es un
  seguimiento operativo, no una funcionalidad de la aplicación.

## Funcionalidades nuevas propuestas

1. **Cierre guiado de jornada:** reunir listas sin completar, avances,
   solicitudes pendientes y preparación de la siguiente clase, reutilizando los
   módulos actuales.
2. **Renovación de matrícula por temporada:** implementada en Inscripciones,
   con confirmación de continuidad, revisión de datos de contacto y control de
   autorizaciones y documentos vigentes. Ver `SCHOOL_MANAGEMENT.md`.
3. **Acciones por lote con revisión previa:** implementadas para asignar pases de
   clase y anular pases sin uso desde Finanzas → Pases de clases.
4. **Informes programados:** implementados en Herramientas → Administración.
   Los profesores responsables pueden activar informes semanales y mensuales.
5. **Conversión de inscripciones:** medir consultas, clases de prueba y
   matrículas, tiempos entre etapas y abandonos de solicitudes, sin confundirlos
   con retiros de alumnos matriculados.
6. **Incidentes de clase:** implementados en Herramientas → Enseñanza y clases.
   El registro está restringido al profesor responsable de cada escuela.

Prioridad sugerida, aún no aprobada: cierre de jornada, renovación de matrícula
y acciones por lote, por su impacto en registros repetidos y uso de planillas.

## Propuesta en evaluación: puesta en marcha guiada de escuelas

Ya existen el alta de escuela y una lista de configuración con progreso y
siguiente paso: `frontend/src/pages/SignupPage.tsx`,
`frontend/src/components/SetupChecklist.tsx` y
`backend/src/signup/signup.service.ts`. La lista consulta horario, mensualidad,
alumnos, autorizaciones, inscripciones, página pública y pagos en línea. Algunos
indicadores solo comprueban que exista un registro; no certifican coherencia
operativa completa.

Se propone ampliar esa base con un asistente breve y reanudable: datos y
responsable; grupos/horarios; modalidad de cobro; incorporación de alumnos y
apoderados; revisión final. Separar preparación de escuela, habilitación de cada
alumno para participar y extras opcionales. Una escuela nueva puede preparar su
configuración antes de tener alumnos. Las autorizaciones se aceptan por las
personas responsables; el asistente no las acepta ni modifica sus reglas.

Alternativas a presentar: lista mejorada, asistente por pasos o asistente más
lista permanente. Recomendación preliminar: la tercera, reutilizando servicios
existentes y validando el estado real al reanudar. No implementar hasta que el
responsable revise la propuesta.

Actualización del 30 de octubre de 2026: el responsable aprobó el asistente más
lista permanente con los cinco pasos. Su implementación y verificaciones se
describen en `GUIDED_SCHOOL_SETUP.md`. Las seis funcionalidades nuevas anteriores
siguen anotadas para retomar; no forman parte de esta aprobación del asistente.
