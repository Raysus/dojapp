# Cierre operativo e inicio guiado — 20 de octubre de 2026

## Entregado

- **Conciliación:** Profesor → Mensualidades → Revisar pagos en línea. Consulta los últimos 100 intentos raíz de la escuela, sin duplicar las distribuciones de un pago familiar. Verificar consulta al proveedor; cerrar enlace solicita su vencimiento. Solo se liberan ajustes después de comprobar con Mercado Pago que el enlace venció hace al menos 30 minutos y que no existen pagos aprobados, en proceso, devoluciones ni diferencias. El historial se conserva. Un intento cuyo enlace no pudo confirmarse requiere soporte; no existe liberación forzada.
- **Pago conjunto:** Familia → Pagos → seleccionar hasta 30 cobros de los hijos bajo la responsabilidad del mismo adulto, de una escuela y moneda CLP. Una preferencia contiene los cobros originales. La confirmación distribuye el pago en una transacción; no crea una deuda sintética ni duplica ingresos. Los mandatos automáticos activos quedan fuera. Un pago iniciado puede continuarse desde el resumen familiar.
- **Confirmaciones:** bloqueo de escuela y cobros, comprobación de importes, referencia y moneda, y una sola referencia externa en el intento raíz. Las repeticiones y respuestas fuera de orden no vuelven a liquidar. Un pago tardío con saldo cambiado o previamente conciliado se conserva para revisión. Una devolución requiere revisión, sin reabrir automáticamente la deuda.
- **Avisos de informes:** al publicar se persiste una marca de envío pendiente y una versión. Un trabajador consulta cada minuto, comprueba matrícula y vínculos actuales y utiliza las suscripciones de avisos existentes. No incluye comentarios, objetivos, salud ni nombres en el aviso. Respeta la preferencia «Exámenes e informes». Los borradores y retiros no generan avisos; editar una publicación no duplica el aviso. Los fallos quedan pendientes de reintento. No se envían correos nuevos.
- **Inicio guiado:** un siguiente paso recomendado, avance real y lista desplegable. Incluye horarios, precios, alumnos, autorizaciones obligatorias e inscripciones. Página pública, inscripciones abiertas y Mercado Pago son opcionales. Distingue errores de consulta de una configuración completa. Explica los perfiles infantiles gestionados por adultos.
- **Publicación:** la compilación de APK requiere activar explícitamente `build_android` en la ejecución manual. Las publicaciones web/API habituales conservan la APK existente.

## Respaldo y recuperación

El servidor conserva el respaldo diario cifrado y la copia externa. El 20 de octubre se comprobaron los registros diarios y se restauró la copia externa de ese día en un PostgreSQL temporal sin red. Se comprobó la carga completa y la lectura de nueve tablas: User, Dojo, DojoMembership, Attendance, StudentContent, LedgerEntry, GuardianLink, StudentFamilyReport y FeeCheckout. No se escribió en producción ni se enviaron correos durante el ejercicio.

El script instalado serializa ejecuciones con `flock`, usa un nombre de contenedor único, exige copia de antigüedad máxima de dos días y usa la misma imagen que PostgreSQL de producción. Mantiene la prueba mensual del día 1. `RESTORE_TEST_NO_MAIL=1` permite el ejercicio manual sin avisos externos.

### Recuperación ante una incidencia

1. Conservar la base afectada y detener las escrituras durante una recuperación real planificada.
2. Recuperar del almacén externo el respaldo cifrado seleccionado y disponer de la frase custodiada fuera del servidor. No registrar secretos en comandos compartidos ni en bitácoras.
3. Ejecutar primero la restauración en un contenedor/base vacía aislada. Verificar carga SQL, restricciones, tablas, fechas y migraciones. No cargar el SQL sobre la base activa.
4. Preparar una instancia de reemplazo compatible con la versión del respaldo, aplicar migraciones pendientes y comprobar salud y accesos con el tráfico aún detenido.
5. Cambiar la conexión únicamente durante la intervención acordada, comprobar los datos y habilitar escrituras. Conservar la base anterior hasta finalizar la revisión y conciliación de operaciones posteriores al respaldo.

## Evidencia de validación

- Migraciones aplicadas a PostgreSQL local desechable.
- Suites de API y web, incluidos avisos de informes y selección familiar.
- `backend/test/operations-qa.cjs`: integración con PostgreSQL real y proveedor simulado. Permisos, reuso de selección exacta, rechazo de selección parcial, importe incorrecto, callbacks concurrentes, conciliación de vencidos, respuesta tardía con saldo cambiado, privacidad y retiro de informes, autenticación y listado de conciliación.
- `backend/scripts/qa-class-operations.ts`: permisos, cupos, recuperaciones, concurrencia y cierres de jornada en otra base desechable.
- Revisión en navegador de escritorio de acceso familiar, resumen de hermanos y formulario público. La cuenta ficticia nueva de profesor conserva su acuerdo legal sin aceptar; no se modificó su aceptación para sortear ese paso.
- Sin pruebas en teléfono, sin cambios de APK y sin pagos reales. El proveedor se simuló en la integración; una transacción externa real no se considera validada por estas pruebas.

Tuu permanece pausado. No se modificaron autenticación, roles, MFA ni las reglas de las autorizaciones obligatorias.

Resultado de las suites de esta entrega: 414 pruebas de API y 213 de web aprobadas (627 en total), además de las comprobaciones con PostgreSQL y de serialización del despliegue. Estos resultados no sustituyen una transacción real con el proveedor.

## Revisión funcional y responsiva — 22 de octubre de 2026

### Incidencia recibida por audio

Al tocar Editar en un grupo situado al final del horario, el formulario se actualizaba arriba sin desplazarlo ni darle foco. Se reprodujo en producción sin guardar datos: Nombre quedó fuera de la vista y el foco permaneció en Editar. Ahora el mismo clic enfoca Nombre y lleva el formulario a la vista, conservando el gesto requerido por los navegadores para solicitar el teclado. Se impiden operaciones simultáneas, se conservan borradores tras errores y se reinicia el editor al cambiar escuela.

### Correcciones adicionales

- Los cambios de requisitos y revisiones documentales actualizan el detalle y los contadores del profesor. Los archivos mayores de 3 MiB se rechazan antes de subirlos.
- Aceptar o adjuntar un reemplazo documental evita que una versión antigua corregida siga reclamando una corrección. Un vínculo de un hijo trasladado no bloquea los avisos de los demás, y el aviso abre al hijo correspondiente.
- La comparación de sedes incluye la asistencia del primer día del mes sin incluir el mes siguiente ni fechas futuras. La caja conserva su criterio de fecha original.
- Los formularios de gestión y horarios indican la necesidad de conexión y deshabilitan acciones que no pueden guardar. Un alumno sin grupos alternativos recibe una explicación en lugar de un formulario imposible.
- El profesor con acuerdo pendiente puede acceder a su propia cuenta y cerrar sesión; la gestión sigue bloqueada hasta aceptar el acuerdo vigente. No se crearon ni aceptaron acuerdos durante la revisión.
- Grids y formularios pueden encogerse dentro de tarjetas estrechas. Textos largos y acciones envuelven; casillas/radios mantienen su tamaño; los controles táctiles tienen al menos 44 px y los diálogos limitan su altura con desplazamiento. Se mantiene la identidad visual.

### Evidencia y prevención

- Suite de API: 441 pruebas en 75 suites, incluidas 27 regresiones nuevas de presupuesto, documentos, seguimiento, permisos familiares y cambios de grupo.
- Suite web: 230 pruebas aprobadas en 66 archivos, incluidas las regresiones de horarios, documentos y navegación de cuenta. API y web suman 671 pruebas; ambas compilaciones de producción finalizaron correctamente.
- PostgreSQL temporal en memoria, separado de las bases existentes: migraciones completas; concurrencia de clases/recuperaciones/cierres; pagos e informes con transportes simulados; 10 escenarios adicionales de continuidad (presupuestos concurrentes, documentos, privacidad, edición simultánea y último cupo de grupo). Las bases creadas por los scripts se eliminan al terminar.
- La landing y las vistas familiares de resumen, clases, pagos, documentos y autorizaciones se comprobaron en navegador de escritorio con marcos reales de 320, 390, 768 y 1280 px: sin desbordamiento horizontal. Los marcos solo fijan el tamaño de la página real; no cambian roles ni sustituyen respuestas del servidor.
- `qa-continuity-operations.ts` queda integrado en el proceso automático de publicación. Rechaza servidores no locales y crea su propia base descartable; usa únicamente datos sintéticos y no inicializa correos, cobros ni notificaciones.
- No se hicieron cobros, envíos ni escrituras de prueba en producción. No se utilizó un teléfono físico. Se descargó y revisó el APK publicado: `com.dojapp.app`, versión pública1.0.1/code2, `assets/capacitor.config.json` con `server.url=https://dojirapp.cl`. Esta instalación recibe el código web al volver a abrir la app; se conserva el paquete y su firma. La apertura efectiva del teclado del sistema operativo queda por confirmar en el dispositivo de la persona reportante.
- Si se solicita una compilación Android en el futuro, un fallo de ese trabajo detiene la publicación: el sitio no anunciará un instalador nuevo cuando su compilación haya fallado.

### Dependencias y comprobación publicada

- Se actualizaron exclusivamente resoluciones compatibles del frontend: `follow-redirects`1.16.1, Vite7.3.7 y Vitest/@vitest4.1.12. `package.json`, Axios y Chai conservan sus versiones/rangos anteriores. Instalación reproducible con `npm ci`, 230 pruebas web y build final correctos; `npm audit` del frontend, incluyendo herramientas de desarrollo, devolvió cero vulnerabilidades conocidas en esta ejecución.
- En la versión funcional publicada se volvió a pulsar Editar en el último grupo de la escuela demo, sin guardar: el campo Nombre quedó enfocado y visible (top341.6/bottom383.6 dentro de una vista de726 px). Se canceló la edición de prueba. Esto confirma el cambio de foco/desplazamiento en navegador; no sustituye la comprobación del teclado nativo en el teléfono.
