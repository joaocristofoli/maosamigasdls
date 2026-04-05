-- CreateTable
CREATE TABLE "PatientContact" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "patientId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isPatient" BOOLEAN NOT NULL DEFAULT false,
    "isPrimaryOperational" BOOLEAN NOT NULL DEFAULT false,
    "isPrimaryResponsible" BOOLEAN NOT NULL DEFAULT false,
    "isCommercialContact" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PatientContact_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Repair obvious legacy contamination: non-self lead copied into patient.phone without emergency shadow
UPDATE "Patient"
SET
    "emergencyContact" = COALESCE((
        SELECT "requesterName"
        FROM "LeadRequest"
        WHERE "LeadRequest"."patientId" = "Patient"."id"
          AND "LeadRequest"."relationship" <> 'proprio'
        ORDER BY "createdAt" DESC
        LIMIT 1
    ), "emergencyContact"),
    "emergencyPhone" = COALESCE((
        SELECT "requesterPhone"
        FROM "LeadRequest"
        WHERE "LeadRequest"."patientId" = "Patient"."id"
          AND "LeadRequest"."relationship" <> 'proprio'
        ORDER BY "createdAt" DESC
        LIMIT 1
    ), "emergencyPhone"),
    "phone" = '',
    "email" = CASE
        WHEN TRIM(COALESCE("email", '')) = COALESCE((
            SELECT COALESCE("requesterEmail", '')
            FROM "LeadRequest"
            WHERE "LeadRequest"."patientId" = "Patient"."id"
              AND "LeadRequest"."relationship" <> 'proprio'
            ORDER BY "createdAt" DESC
            LIMIT 1
        ), '') THEN ''
        ELSE "email"
    END
WHERE TRIM(COALESCE("emergencyContact", '')) = ''
  AND TRIM(COALESCE("emergencyPhone", '')) = ''
  AND EXISTS (
      SELECT 1
      FROM "LeadRequest"
      WHERE "LeadRequest"."patientId" = "Patient"."id"
        AND "LeadRequest"."relationship" <> 'proprio'
        AND REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE("Patient"."phone", ''), '(', ''), ')', ''), ' ', ''), '-', ''), '.', '') =
            REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE("LeadRequest"."requesterPhone", ''), '(', ''), ')', ''), ' ', ''), '-', ''), '.', '')
  );

-- Backfill patient self contact
INSERT INTO "PatientContact" (
    "patientId",
    "name",
    "relationship",
    "phone",
    "email",
    "sortOrder",
    "isPatient",
    "isPrimaryOperational",
    "isPrimaryResponsible",
    "isCommercialContact",
    "updatedAt"
)
SELECT
    "id",
    CASE WHEN TRIM(COALESCE("name", '')) <> '' THEN "name" ELSE 'Paciente' END,
    'Paciente',
    NULLIF(TRIM(COALESCE("phone", '')), ''),
    NULLIF(LOWER(TRIM(COALESCE("email", ''))), ''),
    0,
    true,
    CASE
        WHEN TRIM(COALESCE("phone", '')) <> '' AND TRIM(COALESCE("emergencyPhone", '')) = '' THEN true
        ELSE false
    END,
    false,
    false,
    CURRENT_TIMESTAMP
FROM "Patient";

-- Backfill primary external contact from legacy emergency fields
INSERT INTO "PatientContact" (
    "patientId",
    "name",
    "relationship",
    "phone",
    "email",
    "sortOrder",
    "isPatient",
    "isPrimaryOperational",
    "isPrimaryResponsible",
    "isCommercialContact",
    "updatedAt"
)
SELECT
    "id",
    CASE WHEN TRIM(COALESCE("emergencyContact", '')) <> '' THEN "emergencyContact" ELSE 'Contato principal' END,
    'Responsavel',
    NULLIF(TRIM(COALESCE("emergencyPhone", '')), ''),
    NULL,
    1,
    false,
    true,
    true,
    false,
    CURRENT_TIMESTAMP
FROM "Patient"
WHERE TRIM(COALESCE("emergencyContact", '')) <> ''
   OR TRIM(COALESCE("emergencyPhone", '')) <> '';
