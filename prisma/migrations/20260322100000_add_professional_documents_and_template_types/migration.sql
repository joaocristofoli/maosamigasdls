ALTER TABLE "ContractTemplate" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'CONTRATO_PACIENTE';
ALTER TABLE "ContractTemplate" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'PUBLICADO';
ALTER TABLE "ContractTemplate" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ContractTemplate" ADD COLUMN "description" TEXT;

CREATE TABLE "ProfessionalDocument" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "professionalId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProfessionalDocument_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
