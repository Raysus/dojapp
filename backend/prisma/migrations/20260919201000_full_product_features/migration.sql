UPDATE "BillingPlan" SET
  "description" = 'Para abrir la lista y probar el flujo con un grupo chico.',
  "features" = '["Lista de alumnos y ficha del dojo","Asistencia: presente, tarde e inactivo","Examen e historial de grados","Contenido del estilo: global y por grado","Contabilidad: ingresos, gastos y vencimientos"]'::jsonb
WHERE "id" = 'plan-dojo';

UPDATE "BillingPlan" SET
  "description" = 'Una escuela en operación: clases, archivo y caja al día.',
  "features" = '["Lista de alumnos y ficha del dojo","Asistencia: presente, tarde e inactivo","Examen e historial de grados","Contenido del estilo: global y por grado","Contabilidad: ingresos, gastos y vencimientos"]'::jsonb
WHERE "id" = 'plan-escuela';

UPDATE "BillingPlan" SET
  "description" = 'Para dojos con más alumnos, estadísticas de examen y el mismo control de la sede.',
  "features" = '["Lista de alumnos y ficha del dojo","Asistencia: presente, tarde e inactivo","Examen e historial de grados","Contenido del estilo: global y por grado","Contabilidad: ingresos, gastos y vencimientos","Estadísticas de listo para examen"]'::jsonb
WHERE "id" = 'plan-honbu';

UPDATE "BillingPlan" SET
  "features" = '["Lista de alumnos y ficha del dojo","Asistencia: presente, tarde e inactivo","Examen e historial de grados","Contenido del estilo: global y por grado","Contabilidad: ingresos, gastos y vencimientos","Varias sedes en una misma cuenta","Acompañamiento de implementación"]'::jsonb
WHERE "id" = 'plan-organizacion';
