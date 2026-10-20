# Operación familiar y mesa de torneo

## Pagos familiares

- Profesor: Mensualidades → Pagos y descuentos por familia. Seleccionar apoderado responsable, cobros y montos; indicar efectivo/transferencia y referencia. El registro es atómico: todos los cobros se actualizan o ninguno.
- Se aceptan abonos y descuentos hasta el saldo vigente. Un abono parcial crea un ingreso pagado separado y reduce el saldo del cobro original; al completarlo se registra el saldo final como pagado. Los descuentos no generan ingresos.
- El historial conserva autor, familia, importe, motivo y solicitud. El mismo envío no se registra dos veces. Los movimientos con historial no se borran ni se cambia su importe desde Caja.
- Un convenio familiar se asigna a todos los hijos del responsable para las mensualidades que se generen después. No cambia cobros ya emitidos ni acumula varios convenios por alumno.
- Los intentos reales en línea bloquean ajustes manuales del mismo cobro, incluso si fallaron. Esto es deliberado ante posibles confirmaciones tardías: requiere conciliación por el responsable antes de cualquier corrección administrativa. La pantalla de conciliación permite verificar el resultado y solicitar el cierre de enlaces de Mercado Pago; nunca fuerza la liberación de un resultado incierto. Ver OPERATIONAL_CLOSURE.md.
- Los mandatos automáticos activos impiden ajustes y cambios de convenio. Un saldo de este mes con ajustes debe completarse antes de activar un mandato nuevo.
- Apoderados: Familia → Pagos muestra el resumen de los hijos de esa escuela. El responsable puede seleccionar hasta 30 cobros y pagarlos juntos con Mercado Pago. Los mandatos activos se gestionan por separado.

## Informes mensuales

- Profesor: ficha del alumno → Informe mensual para la familia. Elegir mes, escribir avances y objetivos, guardar borrador o publicar.
- Solo el profesor a cargo publica. Los instructores pueden consultar el borrador. Publicar captura asistencia registrada y promociones del mes; no copia notas privadas ni salud.
- Apoderados: Familia → Progreso → Informes del profesor. Alumno con acceso propio: Mi entrenamiento → Progreso. Solo se devuelven los últimos 12 informes publicados, de sus escuelas y vínculos vigentes.
- Guardar un informe publicado como borrador lo retira de la vista familiar. La publicación es manual. Genera un aviso push mediante cola persistente para las suscripciones habilitadas; respeta la preferencia de exámenes e informes. No se envían correos ni se generan comentarios automáticos.

## Torneos

- Torneo organizado → Mesa en vivo → Abrir marcador. Kumite: configurar duración y advertencias según el reglamento elegido, iniciar el combate y operar reloj/puntos/advertencias. Correcciones requieren motivo; las decisiones quedan registradas.
- El reloj se calcula con hora del servidor. Al terminar el tiempo no se proclama ganador ni descalificación automática. El juez confirma el resultado. Kata conserva su registro de resultados desde la llave.
- Versiones y solicitudes únicas evitan sobrescrituras y duplicación por reintentos. Se requiere conexión; no se encolan decisiones de arbitraje sin conexión.
- Las llaves con actividad de arbitraje no se pueden regenerar ni borrar: se conserva su historial. Tampoco se cambian participantes de una ronda que ya tiene actividad.
- Profesor → Pantalla para el público → Crear enlace por 24 horas. El enlace anterior se invalida al crear otro. Puede revocarse. Solo se guarda su hash.
- La pantalla muestra números estables de participante (también visibles para la mesa), categoría, tatami, llamados, marcador y tiempo. No muestra nombres, clubes, contactos ni salud. Actualiza cada 5 segundos y avisa si perdió conexión. No se habilita por defecto.

## Fuera de este cambio

APK sin modificaciones. Tuu pausado temporalmente: ver TUU_PAYMENTS.md. Las confirmaciones de intentos anteriores siguen habilitadas.
