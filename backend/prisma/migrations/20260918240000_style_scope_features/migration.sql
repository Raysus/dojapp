UPDATE "BillingPlan" SET
  "features" = '["Contenido del estilo: global y por grado","El alumno ve lo global y hasta su cinturón","Asistencia con presente, tarde e inactivos","Historial de grados y examen"]'::jsonb
WHERE "id" IN ('plan-dojo', 'plan-escuela');

UPDATE "BillingPlan" SET
  "features" = '["Contenido del estilo: global y por grado","El alumno ve lo global y hasta su cinturón","Asistencia con presente, tarde e inactivos","Historial de grados y examen","Estadísticas de listo para examen"]'::jsonb
WHERE "id" = 'plan-honbu';

UPDATE "BillingPlan" SET
  "features" = '["Contenido del estilo: global y por grado","El alumno ve lo global y hasta su cinturón","Asistencia con presente, tarde e inactivos","Historial de grados y examen","Varias sedes en una misma cuenta","Acompañamiento de implementación"]'::jsonb
WHERE "id" = 'plan-organizacion';
