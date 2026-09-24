-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'CANCELLED');

-- CreateTable
CREATE TABLE "BillingPlan" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "maxActiveStudents" INTEGER,
    "priceCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CLP',
    "requiresQuote" BOOLEAN NOT NULL DEFAULT false,
    "highlighted" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL,
    "features" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "BillingPlan_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BillingPlan_slug_key" ON "BillingPlan"("slug");

CREATE TABLE "DojoSubscription" (
    "id" TEXT NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "dojoId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DojoSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DojoSubscription_dojoId_key" ON "DojoSubscription"("dojoId");
CREATE INDEX "DojoSubscription_planId_status_idx" ON "DojoSubscription"("planId", "status");

ALTER TABLE "DojoSubscription" ADD CONSTRAINT "DojoSubscription_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DojoSubscription" ADD CONSTRAINT "DojoSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "BillingPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "BillingInquiry" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dojoName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "style" TEXT,
    "planSlug" TEXT NOT NULL,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingInquiry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BillingInquiry_createdAt_idx" ON "BillingInquiry"("createdAt");

INSERT INTO "BillingPlan" ("id", "slug", "name", "description", "maxActiveStudents", "priceCents", "currency", "requiresQuote", "highlighted", "sortOrder", "features", "active")
VALUES
(
  'plan-dojo',
  'dojo',
  'Dojo',
  'Para escuelas que están empezando. Todas las funciones, cupo chico.',
  20,
  0,
  'CLP',
  false,
  false,
  1,
  '["Asistencia, tarde e inactivos","Grados, historial y mesa de examen","Contenidos por grado","Estadísticas del dojo","App para profesores y alumnos"]'::jsonb,
  true
),
(
  'plan-escuela',
  'escuela',
  'Escuela',
  'Operación diaria de un dojo con más alumnos activos.',
  60,
  19990,
  'CLP',
  false,
  false,
  2,
  '["Asistencia, tarde e inactivos","Grados, historial y mesa de examen","Contenidos por grado","Estadísticas del dojo","App para profesores y alumnos"]'::jsonb,
  true
),
(
  'plan-honbu',
  'honbu',
  'Honbu',
  'Para dojos en crecimiento o con varias generaciones en pista.',
  250,
  39990,
  'CLP',
  false,
  true,
  3,
  '["Asistencia, tarde e inactivos","Grados, historial y mesa de examen","Contenidos por grado","Estadísticas del dojo","App para profesores y alumnos"]'::jsonb,
  true
),
(
  'plan-organizacion',
  'organizacion',
  'Organización',
  'Federaciones, asociaciones o redes de dojos. Cupo y precio a medida.',
  NULL,
  0,
  'CLP',
  true,
  false,
  4,
  '["Asistencia, tarde e inactivos","Grados, historial y mesa de examen","Contenidos por grado","Estadísticas del dojo","App para profesores y alumnos","Cupos a medida","Acompañamiento de Dozai"]'::jsonb,
  true
);

INSERT INTO "DojoSubscription" ("id", "status", "dojoId", "planId", "startedAt", "updatedAt")
SELECT 'sub-' || d."id", 'ACTIVE', d."id", 'plan-dojo', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Dojo" d
WHERE NOT EXISTS (
  SELECT 1 FROM "DojoSubscription" s WHERE s."dojoId" = d."id"
);
