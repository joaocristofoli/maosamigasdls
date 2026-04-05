CREATE TABLE "CandidateContract" (
  "id" SERIAL NOT NULL,
  "candidateId" INTEGER NOT NULL,
  "templateId" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'GERADO',
  "signatureDate" TEXT,
  "signatureLocation" TEXT,
  "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "signedAt" TIMESTAMP(3),
  "canceledAt" TIMESTAMP(3),

  CONSTRAINT "CandidateContract_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CandidateContract_candidateId_generatedAt_idx"
  ON "CandidateContract"("candidateId", "generatedAt");

CREATE INDEX "CandidateContract_status_idx"
  ON "CandidateContract"("status");

ALTER TABLE "CandidateContract"
  ADD CONSTRAINT "CandidateContract_candidateId_fkey"
  FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CandidateContract"
  ADD CONSTRAINT "CandidateContract_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "ContractTemplate"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
