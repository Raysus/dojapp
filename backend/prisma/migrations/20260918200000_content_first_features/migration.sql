UPDATE "BillingPlan" SET
  "features" = '["Contenido por grado: video, PDF, texto y enlace","El alumno ve solo el material de su cinturón","Asistencia con presente, tarde e inactivos","Historial de grados y mesa de examen"]'::jsonb
WHERE "id" IN ('plan-dojo', 'plan-escuela');

UPDATE "BillingPlan" SET
  "features" = '["Contenido por grado: video, PDF, texto y enlace","El alumno ve solo el material de su cinturón","Asistencia con presente, tarde e inactivos","Historial de grados y mesa de examen","Estadísticas de listo para examen"]'::jsonb
WHERE "id" = 'plan-honbu';

UPDATE "BillingPlan" SET
  "features" = '["Contenido por grado: video, PDF, texto y enlace","El alumno ve solo el material de su cinturón","Asistencia con presente, tarde e inactivos","Historial de grados y mesa de examen","Varias sedes en una misma cuenta","Acompañamiento de implementación"]'::jsonb
WHERE "id" = 'plan-organizacion';
