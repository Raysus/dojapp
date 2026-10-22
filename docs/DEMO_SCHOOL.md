# Escuela de ejemplo

Desde la app o `/login`, elegir **Mira una escuela de ejemplo**. Desde la landing se abre con **Conocer la app** o **Abrir escuela de ejemplo**. El visitante proporciona sus datos y decide la aceptación de privacidad en el formulario existente; no necesita contraseña de demostración.

## Perfiles

- **Profesor:** Andrea Muñoz; navegación Inicio, Clases, Alumnos, Finanzas y Más.
- **Alumno:** Camila Rojas, adulta; navegación Inicio, Clases, Progreso y Gestiones.
- **Apoderado:** Paula Soto, con Martín e Isidora; conserva el alumno y la escuela al navegar.

La escuela Dojo Kaizen y las cuentas `@demo.dojirapp.cl` son ficticias. Los permisos de demostración siguen siendo de consulta. Abrir un formulario y cambiar sus campos no permite guardar, enviar respuestas ni ejecutar pagos.

## Datos para recorrer

- Cuestionarios identificados como ejemplos de convivencia y seguridad: Camila y Martín tienen un borrador abierto para consultar preguntas sin iniciar un intento. Camila conserva un resultado histórico aprobado. No se presentan como programa oficial de un arte marcial.
- Encuesta abierta con alternativas y comentario opcional; encuesta cerrada con cuatro respuestas adultas ficticias para mostrar resultados agrupados respetando el mínimo de privacidad.
- Inventario con préstamos, devolución parcial y fechas; reparaciones pendientes, en curso y resueltas con historial.
- Presupuestos, planes de clase, ciclo de cuatro sesiones y plantilla reutilizable.
- Informes publicados, objetivos, preparación para examen, seguimiento de alumnos, documentos PDF de ejemplo, solicitud de cambio de grupo y comunicado.
- Solicitudes de inscripción ficticias en revisión documental y con clase de prueba reservada. Carecen de token público y no crean matrículas ni invitaciones.
- Se mantienen alumnos, grados, asistencia, horarios, material, familias, autorizaciones ficticias y caja de los últimos meses.

Todos los documentos indican que son ficticios y no acreditan identidad, salud ni autorizaciones. Los informes se construyen con los registros de asistencia de la propia demo. No se conectan proveedores ni se generan correos, notificaciones, cobros o enlaces privados de calendario.

## Regeneración

La reconstrucción existente al arrancar y cada 24 horas recrea las fechas alrededor del día de Chile. El proceso completo usa una transacción y un bloqueo entre instancias. Si falla, conserva la versión anterior; no queda una escuela borrada a medias. Antes de reconstruir comprueba que las matrículas y vínculos familiares de ese dojo pertenezcan a cuentas de demostración.

La limpieza está limitada a la escuela de ejemplo. Las respuestas de encuestas, intentos teóricos e historiales de mantenimiento se eliminan por sus cascadas respectivas antes de reconstruir los ejemplos. Los registros de visitantes de la demo se conservan.

El ejemplo interactivo de la landing funciona en el navegador con estados locales y muestra los menús reales por perfil; sus cifras y acciones son ilustrativas. La escuela de ejemplo permite recorrer las vistas de la aplicación con datos ficticios persistidos, siempre en modo de consulta.
