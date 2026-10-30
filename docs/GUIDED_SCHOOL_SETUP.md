# Puesta en marcha guiada de una escuela

## Acceso y funcionamiento

El alta gratuita abre `/dojos/:dojoId/configuracion`. El alta con plan de pago
conserva el paso de contratación y ofrece «Continuar configuración de la escuela».
Inicio mantiene un acceso a la configuración, incluso después de finalizar.
Más → Configuración inicial conserva la lista permanente con progreso real.

El asistente contiene cinco pasos: datos de escuela y responsable; grupos y
horarios; modalidad de cobro; incorporación de alumnos; revisión final. La página
pública, los pagos en línea, los exámenes, las encuestas y el inventario son
opcionales y no cuentan en el progreso esencial.

Los pasos confirmados se guardan en el servidor por escuela. Los campos que aún
no se confirmaron permanecen en el formulario durante un error, pero no se
prometen como borrador guardado entre dispositivos. El paso seleccionado también
se conserva. Se puede volver, salir y reanudar en otra sesión autorizada.

## Datos y límites

- Datos: el nombre, disciplina, estilo y responsable se presentan para revisión.
  El contacto opcional actualiza únicamente dirección, comuna, correo y teléfono
  del módulo de página escolar; no publica la página ni cambia identidad/estilo.
- Grupos: nombre/destinatarios, día, inicio, término y cupos opcionales. Se crean
  listas explícitas vacías: posteriormente hay que asignar alumnos desde Horario.
  No se modifica una clase existente desde este formulario. Los accesos externos
  del asistente al horario y mensualidades incluyen un enlace para volver.
- Cobros: una escuela sin mensualidad general puede elegir un monto CLP entero
  (máximo 10 millones) o $0; vencimiento entre 1 y 28. Se guarda un plan general
  y se deja desactivada la generación automática de deudas. No se crean cobros,
  mandatos ni conexiones con proveedores. La fecha inicial se prepara para el
  mes siguiente, como en el módulo de mensualidades, por si posteriormente se
  activa la generación automática desde su configuración existente.
- Un precio general existente se presenta y se administra en Mensualidades. El
  asistente rechaza reemplazarlo, incluso si cambió en otra sesión.
- Alumnos: elegir registro individual, importación, inscripción o incorporación
  posterior. La elección guarda la intención; no importa datos, abre
  inscripciones ni crea personas automáticamente.
- Revisión: una escuela puede finalizar sin alumnos, con los cuatro pasos
  esenciales resueltos. Se comprueba la existencia actual de grupos y plan; no
  basta haberlos creado alguna vez. El estado de las autorizaciones se muestra
  por separado y un fallo de consulta no se presenta como cumplimiento.

Completar el asistente no habilita por sí mismo a un alumno. Las autorizaciones
obligatorias, el permiso opcional de imagen y los controles de participación
conservan su funcionamiento. No se aceptan acuerdos en nombre de otras personas.

## Permisos, persistencia y concurrencia

Solo el profesor responsable de la escuela puede consultar o guardar el
asistente. Se reutilizan autenticación y autorización existentes, con una nueva
comprobación de membresía dentro de la transacción y bloqueo de la fila durante
la escritura. Instructor, coordinación, familia y permisos académicos delegados
no obtienen acceso a la configuración por esta entrega.

La migración aditiva `20261108120000_guided_school_setup` agrega únicamente
`SchoolSetupProgress`. Cada guardado usa una versión y bloqueo de escuela:
una segunda petición concurrente o un reintento con versión anterior devuelve
409 y no crea otro grupo o plan. Tras una respuesta incierta hay que actualizar
para comprobar lo guardado. Las altas/cambios de planes de Mensualidades usan el
mismo bloqueo de escuela para evitar dos planes generales durante el alta.
Las modificaciones del asistente conservan un evento de auditoría sin copiar
los datos de contacto a la bitácora.

No se modifican roles, MFA, términos, porcentajes, estado de Tuu ni APK. Las
herramientas requieren conexión. Las validaciones nuevas están en
`school-setup.service.spec.ts`, `SchoolSetupPage.test.tsx` y
`e2e-real/school-setup.spec.ts`; el último utiliza HTTP, PostgreSQL y sesiones
reales locales con transportes externos sustituidos por dobles de prueba.

## Validación de entrega

El 30 de octubre de 2026 aprobaron 999 pruebas de backend y 479 de frontend,
con sus controles de cobertura, tipos, lint y compilaciones. También aprobaron
los controles de mantenedor, SSO, monitor y recuperación. Se actualizaron dos
fixtures que no reflejaban los módulos ya existentes, sin alterar esos módulos.

Los 16 recorridos generales de navegador aprobaron con API y PostgreSQL reales
locales. Los tres recorridos del asistente aprobaron en otra base desechable:
guardado/reanudación desde una segunda sesión, escuela sin alumnos, modalidad
sin mensualidad, finalización, restricciones de acceso, reintentos concurrentes
y configuración simultánea desde Mensualidades. Se verificaron anchos 320,
390, 768 y 1280, con inspección de las capturas de datos y revisión final.
No se usó un teléfono físico ni información de producción.
