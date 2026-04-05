-- AlterTable
ALTER TABLE "Shift" ADD COLUMN "payOverrideAmount" REAL;
ALTER TABLE "Shift" ADD COLUMN "payOverrideReason" TEXT;

-- CreateTable
CREATE TABLE "ServiceExecution" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "patientId" INTEGER NOT NULL,
    "professionalId" INTEGER NOT NULL,
    "serviceType" TEXT NOT NULL,
    "executionDate" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "payOverrideAmount" REAL,
    "payOverrideReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ServiceExecution_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ServiceExecution_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProfessionalPaymentBatch" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "reference" TEXT NOT NULL,
    "paymentDate" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "createdByUserId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProfessionalPaymentBatch_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProfessionalPayable" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "professionalId" INTEGER NOT NULL,
    "patientId" INTEGER,
    "proposalId" INTEGER,
    "contractId" INTEGER,
    "shiftId" INTEGER,
    "serviceExecutionId" INTEGER,
    "sourceType" TEXT NOT NULL,
    "sourceDate" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "competence" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "calculationBase" TEXT,
    "pricingSnapshot" TEXT,
    "contractSnapshot" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "paidAt" TEXT,
    "paidByUserId" INTEGER,
    "paymentBatchId" INTEGER,
    "adjustmentReason" TEXT,
    "cancellationReason" TEXT,
    CONSTRAINT "ProfessionalPayable_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProfessionalPayable_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProfessionalPayable_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "Proposal" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProfessionalPayable_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProfessionalPayable_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProfessionalPayable_serviceExecutionId_fkey" FOREIGN KEY ("serviceExecutionId") REFERENCES "ServiceExecution" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProfessionalPayable_paidByUserId_fkey" FOREIGN KEY ("paidByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ProfessionalPayable_paymentBatchId_fkey" FOREIGN KEY ("paymentBatchId") REFERENCES "ProfessionalPaymentBatch" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProfessionalFinancialAudit" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "payableId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "previousStatus" TEXT,
    "newStatus" TEXT,
    "previousAmount" REAL,
    "newAmount" REAL,
    "reason" TEXT,
    "actorUserId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProfessionalFinancialAudit_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "ProfessionalPayable" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ProfessionalFinancialAudit_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ProfessionalPaymentBatch_reference_key" ON "ProfessionalPaymentBatch"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "ProfessionalPayable_shiftId_key" ON "ProfessionalPayable"("shiftId");

-- CreateIndex
CREATE UNIQUE INDEX "ProfessionalPayable_serviceExecutionId_key" ON "ProfessionalPayable"("serviceExecutionId");
