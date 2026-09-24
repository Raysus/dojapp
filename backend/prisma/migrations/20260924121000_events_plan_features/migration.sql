UPDATE "BillingPlan" SET
  "features" = '["Lista de alumnos y ficha del dojo","Asistencia: presente, tarde e inactivo","Examen e historial de grados","Contenido del estilo: global y por grado","Eventos: próximos encuentros del dojo","Contabilidad: ingresos, gastos y vencimientos"]'::jsonb
WHERE "id" = 'plan-dojo';

UPDATE "BillingPlan" SET
  "features" = '["Lista de alumnos y ficha del dojo","Asistencia: presente, tarde e inactivo","Examen e historial de grados","Contenido del estilo: global y por grado","Eventos: próximos encuentros del dojo","Contabilidad: ingresos, gastos y vencimientos"]'::jsonb
WHERE "id" = 'plan-escuela';

UPDATE "BillingPlan" SET
  "features" = '["Lista de alumnos y ficha del dojo","Asistencia: presente, tarde e inactivo","Examen e historial de grados","Contenido del estilo: global y por grado","Eventos: próximos encuentros del dojo","Contabilidad: ingresos, gastos y vencimientos","Estadísticas de listo para examen"]'::jsonb
WHERE "id" = 'plan-honbu';

UPDATE "BillingPlan" SET
  "features" = '["Lista de alumnos y ficha del dojo","Asistencia: presente, tarde e inactivo","Examen e historial de grados","Contenido del estilo: global y por grado","Eventos: próximos encuentros del dojo","Contabilidad: ingresos, gastos y vencimientos","Varias sedes en una misma cuenta","Acompañamiento de implementación"]'::jsonb
WHERE "id" = 'plan-organizacion';
