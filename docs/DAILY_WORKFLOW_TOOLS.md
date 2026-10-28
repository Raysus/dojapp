# Herramientas para el trabajo diario

Esta ampliación incluye los puntos 1, 2, 3, 5, 6, 7 y 8 de la propuesta. El punto 4 (secretaría y tesorería) queda excluido. No cambia los perfiles de coordinación, auditoría o arbitraje de la entrega anterior.

## Dónde encontrarlas

- **Buscar:** encabezado de la aplicación y Mi cuenta. Busca alumnos y apoderados para docentes, cobros escolares para el profesor responsable y actividades. Los alumnos y apoderados reciben únicamente resultados dentro de su acceso actual; los cobros de hijos requieren responsabilidad de pagos.
- **Mis accesos rápidos:** Inicio de la escuela. Hasta seis herramientas de entre las que ya permite la membresía. Guardado personal por cuenta y escuela, con control de cambios entre dispositivos.
- **Mis textos reutilizables:** Registro rápido, dentro de observaciones o justificaciones. Plantillas personales, inserción explícita y hasta treinta textos generales. Evitar nombres y antecedentes clínicos en las plantillas.
- **Importar historial / Conciliación bancaria:** revisar y relacionar columnas después de subir el archivo; guardar hasta diez formatos personales por tipo. El formato usa nombres de encabezados únicos y exige revisión si cambiaron. La aplicación de columnas no confirma registros.
- **Conciliación bancaria → Distribuir entre varios cobros o combinar abonos:** permite pagos parciales, hermanos y varias transferencias para una deuda. Cada fila seleccionada debe distribuir su importe completo. Conserva la protección frente a intentos en línea y cobro automático. No conecta el banco ni mueve fondos.
- **Exámenes → Configurar evaluación teórica → Variantes por alumno:** orden de preguntas y alternativas, y cantidad por alumno. La variante se genera una sola vez al convocar. Cada intento usa la misma copia. Las convocatorias anteriores no cambian. El análisis por pregunta cuenta el primer intento entregado de cada convocatoria, agrupado por versión, y usa las alternativas de su copia.
- **Herramientas → Enseñanza → Espacios y reemplazos:** crear salas/tatamis, asignar instructor y espacio por período a una clase, reservar una actividad publicada o una actividad independiente de un día. Los reemplazos temporales heredan el espacio habitual cuando no se indica otro. El responsable puede publicar un aviso para las familias actuales de esa clase; canales adicionales mantienen su confirmación habitual.

## Calendario y límites

Se planifica desde hoy hasta 366 días futuros, con hasta 50 espacios activos y 200 asignaciones vigentes. No se admiten reservas que crucen medianoche. Las clases usan su día y horario habituales, con prioridad de los cambios manuales de calendario; las suspensiones y vacaciones liberan esos recursos. Al modificar horario, vacaciones o actividades se vuelven a comprobar las coincidencias. Una reserva de docente requiere membresía docente vigente y correo verificado, y no concede permisos adicionales.

Las ediciones generan una nueva asignación y conservan el historial anterior hasta ayer; retirar aplica desde hoy. Un reemplazo puede retirarse solo si el regreso del instructor habitual no genera otro conflicto. Una clase con espacio asignado debe respetar su capacidad y la nómina configurada. Para grupos sin nómina ni cupo definido no puede verificarse un aforo real: el docente debe configurar esos datos. Los conflictos de docentes entre escuelas se informan sin revelar nombres o actividades ajenos.

Las fechas numéricas de Excel se interpretan con su calendario 1900/1904; el día inexistente 1900-02-29 se rechaza. CSV conserva sus valores: usar YYYY-MM-DD o DD/MM/YYYY. RUT y referencias deben conservarse como texto para no perder ceros iniciales. No se ejecutan fórmulas o macros. Se mantienen los límites previos de 500 filas por importación y 5 MB.

## Persistencia y despliegue

Migración aditiva `20261106120000_daily_workflow_tools`: preferencias personales, comprobantes de distribución bancaria, espacios, asignaciones y metadatos públicos de calendario. No modifica autenticación, MFA, autorizaciones obligatorias, comisión del 1% ni habilita Tuu.

La validación de PostgreSQL está en `backend/scripts/qa-daily-workflow.ts`. Solo acepta una base local `operations_qa`, crea una base temporal, aplica todas las migraciones y la elimina al terminar. Comprueba permisos, conservación de saldos, reintentos, reversión ante fallos, reservas concurrentes, calendario, sustituciones y variantes guardadas. No inicia correo, push ni cobros externos. CI ejecuta este control antes de desplegar.
