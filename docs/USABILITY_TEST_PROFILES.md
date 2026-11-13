# Perfiles para probar la usabilidad de Dojirapp

El número de cada perfil identifica el recorrido de prueba en web de escritorio y móvil. Algunas personas tienen el mismo rol de cuenta con tareas o permisos distintos. Una cuenta también puede reunir varios perfiles.

Los recorridos de los **perfiles 1 a 9** se realizaron en la revisión anterior. Para los **perfiles 10 a 23**, la cobertura de esta tanda se detalla después de la lista.

## Escuela, alumnos y familias

1. **Sensei o profesor responsable.** Configurar la escuela, incorporar alumnos, gestionar clases, exámenes y mensualidades.
2. **Instructor.** Encontrar su clase, consultar el plan y pasar asistencia.
3. **Alumno adulto con cuenta propia.** Consultar horarios, estudiar material, revisar su progreso y pagar mensualidades.
4. **Alumno con acceso compartido.** Entrar con su cuenta y encontrar sus clases y evaluaciones. El adulto responsable gestiona pagos y autorizaciones.
5. **Alumno con perfil gestionado.** Su experiencia se prueba desde la cuenta del apoderado, ya que el alumno no inicia sesión.
6. **Apoderado responsable de pagos.** Cambiar de hijo o escuela, pagar mensualidades, responder autorizaciones y revisar documentos.
7. **Apoderado sin responsabilidad de pagos.** Seguir las clases, los avisos y el progreso de los alumnos vinculados.

## Funciones especiales y administración

8. **Coordinador de escuela.** Consultar calendario, equipo y reportes.
9. **Auditor o contador.** Revisar caja, movimientos y actividad.
10. **Juez de torneo.** Encontrar su tatami, operar el marcador y registrar resultados.
11. **Representante de organización.** Publicar material para las escuelas de su organización.
12. **Director de organización.** Consultar sus escuelas y resolver convocatorias de examen según sus permisos.
13. **Examinador invitado.** Encontrar y evaluar el examen que tiene asignado.
14. **Observador académico.** Consultar el directorio y la mesa de exámenes.
15. **Persona con permiso de consulta financiera.** Encontrar y revisar los movimientos de las escuelas autorizadas.
16. **Revisor documental.** Revisar documentos y solicitar correcciones.
17. **Persona con permiso de coordinación de equipo.** Consultar integrantes y gestionar instructores autorizados.
18. **Persona con permisos personalizados.** Encontrar las herramientas disponibles según su asignación.
19. **Administrador de Dojirapp.** Gestionar cuentas, escuelas, permisos y auditoría.

## Personas que llegan sin cuenta

20. **Visitante que está conociendo Dojirapp.** Entender para qué sirve, explorar los planes y abrir la escuela de ejemplo.
21. **Profesor que quiere crear una escuela.** Registrarse y completar la configuración inicial.
22. **Alumno adulto o apoderado que solicita una inscripción.** Encontrar el formulario, entender las autorizaciones y verificar su correo.
23. **Espectador de torneo.** Abrir el enlace público y entender el marcador, los llamados y el estado del combate.

## Validación de los perfiles 10 a 23

- **10 y 23.** El juez abre el tatami, recibe el inicio del combate y confirma el resultado de kata. El espectador ve el llamado y conserva el tatami seleccionado cuando cambia la programación. Chromium con respuestas simuladas.
- **11.** El representante publica para su organización tras elegir el alcance. Al reabrir el formulario vuelve a quedar seleccionada su escuela. Chromium con respuestas simuladas y pruebas de autorización del backend.
- **12 a 14.** El director cambia de escuela y resuelve una convocatoria. El examinador actúa dentro de su asignación, incluida una convocatoria individual. El observador consulta la mesa sin controles de edición. Chromium con respuestas simuladas y pruebas de alcance del backend.
- **15 a 18.** El delegado consulta finanzas, el revisor solicita una corrección, el coordinador agrega y retira un instructor y el perfil personalizado ve cómo se retira un módulo tras actualizar permisos. Chromium con respuestas simuladas. La API real también comprueba el aislamiento de cuentas ajenas a la escuela.
- **19.** Se revisó el acceso a catálogo, usuarios y planes a 320, 390 y 768 px con respuestas simuladas. Con PostgreSQL local, el administrador asignó un instructor desde el panel y consultó la auditoría global por API. Se comprobó que un profesor no tenga acceso a esa auditoría.
- **20.** El visitante compara planes y entra a la escuela de ejemplo con una sesión ficticia. Chromium con respuestas simuladas.
- **21.** Se revisó el alta de una escuela desde el sitio y el acceso a la configuración guiada con datos ficticios y PostgreSQL local.
- **22.** El responsable solicita inscripción pública, confirma su correo y el profesor aprueba una sola matrícula. API y PostgreSQL locales, con transporte de correo simulado.

La revisión web móvil usó emulación de Chromium. Los recorridos de permisos con respuestas simuladas prueban lo que muestra el navegador, y las comprobaciones de aislamiento del servidor se ejecutaron por separado.
