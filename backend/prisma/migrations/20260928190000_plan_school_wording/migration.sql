UPDATE "BillingPlan" SET
  "name" = 'Escuela'
WHERE "id" = 'plan-escuela';

UPDATE "BillingPlan" SET
  "description" = 'Para escuelas con más alumnos, estadísticas de examen y el mismo control de la sede.'
WHERE "id" = 'plan-honbu';

UPDATE "BillingPlan" SET
  "features" = (
    SELECT jsonb_agg(
      CASE f
        WHEN 'Lista de alumnos y ficha del dojo' THEN 'Lista de alumnos y ficha de la escuela'
        WHEN 'Eventos: próximos encuentros del dojo' THEN 'Eventos: próximos encuentros de la escuela'
        ELSE f
      END
      ORDER BY ord
    )
    FROM jsonb_array_elements_text("features") WITH ORDINALITY AS t(f, ord)
  )
WHERE "features" IS NOT NULL AND jsonb_typeof("features") = 'array';
