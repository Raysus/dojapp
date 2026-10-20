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
