# Operación del profesor y exámenes

## Bandeja

Inicio de escuela → Pendientes → Bandeja operativa. Reúne inscripciones con correo verificado pendientes de revisión, alumnos sin aceptación vigente de las dos autorizaciones obligatorias, los últimos intentos de pago en línea pendientes de conciliación y borradores locales (cierres/exámenes y asistencias con problemas). Los datos de inscripciones y conciliación solo se consultan para profesores de la escuela. Imagen es opcional; su rechazo no se cuenta como impedimento para participar. Una consulta fallida se muestra como información no disponible, nunca como «todo al día». Actualizar pendientes vuelve a consultar los servicios existentes. Los registros locales corresponden a la cuenta y dispositivo.

## Pautas por grado

Examen → Configurar pautas por grado (profesor). Se pueden seleccionar Kihon, Kata, Kumite y Actitud, con descripción de qué evaluar, ponderación (suma 100%), mínimo por criterio y nota final mínima. Se conserva la escala 1,0–7,0. El instructor evalúa pero no cambia la configuración de la escuela.

Al convocar se guarda una copia de la pauta del grado objetivo. Editarla no altera convocatorias existentes ni exámenes históricos. Volver a convocar actualiza la pauta y la versión del llamado; un borrador anterior requerirá revisión. Las convocatorias anteriores sin pauta configurada mantienen su evaluación básica. La aprobación con pauta exige notas completas y todos sus mínimos; el servidor calcula la nota ponderada y no acepta una nota final arbitraria.

## Examen sin conexión

1. Abrir Examen con conexión y pulsar «Preparar lista y pautas» en el dispositivo que se utilizará.
2. Abrir Pauta y registrar notas/observaciones. Los borradores se guardan por cuenta, escuela y convocatoria. La copia descargada omite el correo.
3. Sin señal se puede guardar una decisión como borrador. No se actualizan grados ni se emiten diplomas localmente.
4. Con conexión, revisar y confirmar cada resultado desde Examen. También hay accesos en Centro de sincronización y Bandeja operativa. El botón general de sincronización no aprueba exámenes automáticamente.
5. Si cambia la convocatoria, se conserva el borrador y se solicita revisión. Es posible aplicar las notas a la versión actual después de una confirmación explícita, revisando su pauta, o descartar el borrador.

El envío usa la sesión original y revalida los permisos, la convocatoria y las autorizaciones obligatorias para aprobar. Identificador de solicitud persistido para reintentos tras pérdida de respuesta; el mismo envío no crea otra promoción o diploma. Resultado, grado, historial de promoción, folio y auditoría se confirman en una transacción con bloqueo por escuela. Las ediciones concurrentes del borrador en otra pestaña se detectan para evitar sobrescribirlas. Los datos guardados en este dispositivo no se transfieren a otro; borrar el almacenamiento del sitio elimina las copias locales.

## Despliegue

Migración aditiva `20261023120000_exam_rubrics_offline`: configuración JSON en Dojo, copia de pauta y clave única de envío en ExamCall. No reescribe exámenes históricos ni activa pautas automáticamente. Se mantienen los roles y controles de participación existentes.
