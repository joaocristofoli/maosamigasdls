-- Service catalog metadata
ALTER TABLE "ServiceType" ADD COLUMN "defaultDurationHours" REAL;
ALTER TABLE "ServiceType" ADD COLUMN "allowedProfessionalTypes" TEXT NOT NULL DEFAULT '["CUIDADOR","TECNICO_ENFERMAGEM","ENFERMEIRO"]';

-- Service execution temporal slot
ALTER TABLE "ServiceExecution" ADD COLUMN "startTime" TEXT;
ALTER TABLE "ServiceExecution" ADD COLUMN "endTime" TEXT;
ALTER TABLE "ServiceExecution" ADD COLUMN "durationHours" REAL;

-- Canonicalize legacy categories and care types
UPDATE "ServiceType"
SET "category" = 'SERVICO'
WHERE "category" IN ('AVULSO', 'SERVICO_AVULSO');

UPDATE "ServiceType"
SET "category" = 'SERVICO_ADICIONAL_PLANTAO'
WHERE "category" IN ('ADICIONAL_PLANTAO');

UPDATE "ServiceType"
SET "defaultDurationHours" = COALESCE("defaultDurationHours", "baseHours", 1);

UPDATE "ServiceType"
SET "usePricing" = false
WHERE "category" IN ('SERVICO', 'SERVICO_ADICIONAL_PLANTAO');

UPDATE "Evaluation"
SET "serviceType" = 'SERVICO'
WHERE "serviceType" IN ('SERVICO_AVULSO', 'AVULSO');

UPDATE "Proposal"
SET "careType" = 'SERVICO'
WHERE "careType" IN ('SERVICO_AVULSO', 'AVULSO');

UPDATE "Evaluation"
SET "careNeeds" = REPLACE(REPLACE("careNeeds", '"SERVICO_AVULSO"', '"SERVICO"'), '"AVULSO"', '"SERVICO"')
WHERE "careNeeds" LIKE '%SERVICO_AVULSO%'
   OR "careNeeds" LIKE '%"AVULSO"%';
