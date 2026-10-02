UPDATE "BillingPlan" SET
  "features" = '["Lista de alumnos y ficha de la escuela","Horario y asistencia por clase, también sin señal","Requisitos por grado, examen y diploma con folio","Contenido del estilo: global y por grado","Cuenta de apoderado para las familias","Torneos, eventos y libreta de budo","Caja: ingresos, gastos y vencimientos"]'::jsonb
WHERE "id" IN ('plan-dojo', 'plan-escuela');

UPDATE "BillingPlan" SET
  "features" = '["Lista de alumnos y ficha de la escuela","Horario y asistencia por clase, también sin señal","Requisitos por grado, examen y diploma con folio","Contenido del estilo: global y por grado","Cuenta de apoderado para las familias","Torneos, eventos y libreta de budo","Caja: ingresos, gastos y vencimientos","Estadísticas de listo para examen"]'::jsonb
WHERE "id" = 'plan-honbu';

UPDATE "BillingPlan" SET
  "features" = '["Lista de alumnos y ficha de la escuela","Horario y asistencia por clase, también sin señal","Requisitos por grado, examen y diploma con folio","Contenido del estilo: global y por grado","Cuenta de apoderado para las familias","Torneos, eventos y libreta de budo","Caja: ingresos, gastos y vencimientos","Estadísticas de listo para examen","Varias sedes en una misma cuenta","Acompañamiento de implementación"]'::jsonb
WHERE "id" = 'plan-organizacion';
