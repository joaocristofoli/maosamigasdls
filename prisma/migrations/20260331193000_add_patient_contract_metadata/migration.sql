ALTER TABLE "Patient"
  ADD COLUMN IF NOT EXISTS "contractResponsibleCpf" TEXT,
  ADD COLUMN IF NOT EXISTS "contractResponsibleAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "contractSignatureDate" TEXT,
  ADD COLUMN IF NOT EXISTS "contractSignatureLocation" TEXT;
