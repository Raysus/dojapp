# Navegación de Dojirapp

## Sensei e instructores

La navegación principal se organiza por tareas frecuentes:

- **Inicio:** preparar la próxima clase, pasar lista, revisar tareas y avisos.
- **Clases:** asistencia, horario, planes, ciclos, material, grados, exámenes y actividades.
- **Alumnos:** listado con búsqueda, filtros y acceso a cada ficha; altas e inscripciones según permisos.
- **Finanzas:** mensualidades, caja, presupuestos y resumen mensual. Comparación de escuelas solo para el responsable.
- **Más:** buscador de herramientas y seis grupos plegables: Enseñanza y clases, Alumnos y familias, Finanzas, Comunicación, Equipamiento y Administración. Incluye la configuración inicial y las utilidades.

El selector de escuela se mantiene separado del menú de cuenta. Cuenta, apariencia, avisos, ayuda y salida están agrupados en el perfil. La navegación móvil utiliza las mismas áreas que la de escritorio.

## Alumnos y apoderados

- **Inicio:** resumen y avisos.
- **Clases:** horario, agenda familiar y material de estudio.
- **Progreso:** avance, preparación y evaluación, e informes.
- **Gestiones:** pagos, autorizaciones, documentos y encuestas.

Las opciones de cada área se muestran con enlaces secundarios en escritorio y un selector compacto en móvil. El cambio de área familiar conserva el alumno y la escuela seleccionados. Un profesor o alumno con hijos vinculados puede entrar a Mi familia y volver a su vista habitual; esto solo cambia la navegación presentada.

## Compatibilidad y permisos

Se mantienen las rutas anteriores de material, eventos, encuestas y los parámetros familiares como `ver=pagos`, `ver=firmas` o `ver=documentos`. Las notificaciones nuevas apuntan directamente a evaluación, informes y documentos. Los retornos de pago y autorizaciones llevan a Gestiones.

La reorganización no modifica los roles autenticados ni las comprobaciones de acceso del servidor, MFA, consentimiento o cobros. Si falla la carga de escuelas, se ofrece reintentar y no se confunde el fallo con una cuenta sin escuelas asignadas.
