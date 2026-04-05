ALTER TABLE "ServiceExecution" ADD COLUMN IF NOT EXISTS "acceptanceStatus" TEXT;
ALTER TABLE "ServiceExecution" ADD COLUMN IF NOT EXISTS "acceptanceToken" TEXT;
ALTER TABLE "ServiceExecution" ADD COLUMN IF NOT EXISTS "groupToken" TEXT;
ALTER TABLE "ServiceExecution" ADD COLUMN IF NOT EXISTS "inviteSentAt" TIMESTAMP(3);
ALTER TABLE "ServiceExecution" ADD COLUMN IF NOT EXISTS "respondedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "ServiceExecution_acceptanceToken_key"
ON "ServiceExecution"("acceptanceToken");

UPDATE "Shift"
SET "status" = CASE
  WHEN "status" = 'AGENDADO' AND "acceptanceStatus" = 'PENDENTE' THEN 'AGUARDANDO_ACEITE'
  WHEN "status" = 'AGENDADO' AND "acceptanceStatus" = 'RECUSADO' THEN 'RECUSADO'
  WHEN "status" = 'AGENDADO' THEN 'CONFIRMADO'
  ELSE "status"
END
WHERE "status" IN ('AGENDADO', 'RASCUNHO', 'CONFIRMADO', 'REALIZADO', 'CANCELADO');

UPDATE "ServiceExecution"
SET "status" = CASE
  WHEN "status" = 'AGENDADO' THEN 'CONFIRMADO'
  ELSE "status"
END
WHERE "status" IN ('AGENDADO', 'CONFIRMADO', 'REALIZADO', 'CANCELADO');
