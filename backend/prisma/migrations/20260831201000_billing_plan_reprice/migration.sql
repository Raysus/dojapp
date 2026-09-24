UPDATE "BillingPlan" SET
  "name" = 'Hajime',
  "description" = 'Para abrir la lista y probar el flujo con un grupo chico.',
  "maxActiveStudents" = 15,
  "priceCents" = 0,
  "requiresQuote" = false,
  "highlighted" = false,
  "sortOrder" = 1,
  "features" = '["Asistencia con presente, tarde e inactivos","Historial de grados y mesa de examen","Contenido visible según el grado","Panel del sensei y del alumno"]'::jsonb
WHERE "id" = 'plan-dojo';

UPDATE "BillingPlan" SET
  "name" = 'Dojo',
  "description" = 'Una escuela en operación: clases, grados y contenidos al día.',
  "maxActiveStudents" = 35,
  "priceCents" = 12900,
  "requiresQuote" = false,
  "highlighted" = false,
  "sortOrder" = 2,
  "features" = '["Asistencia con presente, tarde e inactivos","Historial de grados y mesa de examen","Contenido visible según el grado","Panel del sensei y del alumno"]'::jsonb
WHERE "id" = 'plan-escuela';

UPDATE "BillingPlan" SET
  "name" = 'Linaje',
  "description" = 'Cuando el dojo ya tiene generaciones, exámenes y material propio.',
  "maxActiveStudents" = 100,
  "priceCents" = 26900,
  "requiresQuote" = false,
  "highlighted" = true,
  "sortOrder" = 3,
  "features" = '["Asistencia con presente, tarde e inactivos","Historial de grados y mesa de examen","Contenido visible según el grado","Panel del sensei y del alumno","Estadísticas de listo para examen"]'::jsonb
WHERE "id" = 'plan-honbu';

UPDATE "BillingPlan" SET
  "name" = 'Red',
  "description" = 'Asociaciones o varias sedes. Cupo y acompañamiento a medida.',
  "maxActiveStudents" = NULL,
  "priceCents" = 0,
  "requiresQuote" = true,
  "highlighted" = false,
  "sortOrder" = 4,
  "features" = '["Asistencia con presente, tarde e inactivos","Historial de grados y mesa de examen","Contenido visible según el grado","Panel del sensei y del alumno","Varias sedes en una misma cuenta","Acompañamiento de implementación"]'::jsonb
WHERE "id" = 'plan-organizacion';
