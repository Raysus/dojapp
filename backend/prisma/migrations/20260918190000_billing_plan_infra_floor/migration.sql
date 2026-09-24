UPDATE "BillingPlan" SET
  "description" = 'Para abrir la lista y probar el flujo con un grupo chico.',
  "maxActiveStudents" = 15,
  "priceCents" = 0,
  "requiresQuote" = false,
  "highlighted" = false,
  "sortOrder" = 1
WHERE "id" = 'plan-dojo';

UPDATE "BillingPlan" SET
  "name" = 'Dojo',
  "description" = 'El piso para tener el sistema andando: cubre el servidor y el dominio .cl de NIC.',
  "maxActiveStudents" = 35,
  "priceCents" = 20900,
  "requiresQuote" = false,
  "highlighted" = true,
  "sortOrder" = 2
WHERE "id" = 'plan-escuela';

UPDATE "BillingPlan" SET
  "name" = 'Linaje',
  "description" = 'Cuando el dojo ya tiene generaciones, exámenes y material propio.',
  "maxActiveStudents" = 100,
  "priceCents" = 34900,
  "requiresQuote" = false,
  "highlighted" = false,
  "sortOrder" = 3
WHERE "id" = 'plan-honbu';
