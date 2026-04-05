ALTER TABLE "PatientContact" ADD COLUMN "isResponsible" BOOLEAN NOT NULL DEFAULT false;

UPDATE "PatientContact"
SET "isResponsible" = true
WHERE "isPrimaryResponsible" = true;
