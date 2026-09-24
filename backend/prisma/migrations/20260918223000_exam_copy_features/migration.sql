UPDATE "BillingPlan" SET
  "features" = '["Contenido por grado: video, PDF, texto y enlace","El alumno ve el material hasta su grado","Asistencia con presente, tarde e inactivos","Historial de grados y examen"]'::jsonb
WHERE "id" IN ('plan-dojo', 'plan-escuela');

UPDATE "BillingPlan" SET
  "features" = '["Contenido por grado: video, PDF, texto y enlace","El alumno ve el material hasta su grado","Asistencia con presente, tarde e inactivos","Historial de grados y examen","Estadísticas de listo para examen"]'::jsonb
WHERE "id" = 'plan-honbu';

UPDATE "BillingPlan" SET
  "features" = '["Contenido por grado: video, PDF, texto y enlace","El alumno ve el material hasta su grado","Asistencia con presente, tarde e inactivos","Historial de grados y examen","Varias sedes en una misma cuenta","Acompañamiento de implementación"]'::jsonb
WHERE "id" = 'plan-organizacion';
