/*
  Warnings:

  - Added the required column `updatedAt` to the `Evaluation` table without a default value. This is not possible if the table is not empty.

*/
-- CreateTable
CREATE TABLE "ProfessionalEscalation" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "conditionCode" TEXT NOT NULL,
    "conditionName" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "minProfessional" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Evaluation" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "patientId" INTEGER NOT NULL,
    "evaluatorId" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'EM_ANDAMENTO',
    "currentStep" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "discovery" TEXT,
    "personalData" TEXT,
    "diagnoses" TEXT,
    "fallHistory" TEXT,
    "assistiveDevices" TEXT,
    "medications" TEXT,
    "abemid" TEXT,
    "katzScale" TEXT,
    "contractClauses" TEXT,
    "clinicalCondition" TEXT NOT NULL DEFAULT '',
    "mobility" TEXT NOT NULL DEFAULT '',
    "consciousness" TEXT NOT NULL DEFAULT '',
    "feeding" TEXT NOT NULL DEFAULT '',
    "hygiene" TEXT NOT NULL DEFAULT '',
    "specialNeeds" TEXT NOT NULL DEFAULT '',
    "serviceType" TEXT NOT NULL DEFAULT '',
    "frequency" TEXT NOT NULL DEFAULT '',
    "shift" TEXT NOT NULL DEFAULT '',
    "observations" TEXT NOT NULL DEFAULT '',
    "recommendedProfType" TEXT,
    "riskLevel" TEXT,
    CONSTRAINT "Evaluation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Evaluation_evaluatorId_fkey" FOREIGN KEY ("evaluatorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Evaluation" ("clinicalCondition", "consciousness", "createdAt", "evaluatorId", "feeding", "frequency", "hygiene", "id", "medications", "mobility", "observations", "patientId", "serviceType", "shift", "specialNeeds") SELECT "clinicalCondition", "consciousness", "createdAt", "evaluatorId", "feeding", "frequency", "hygiene", "id", "medications", "mobility", "observations", "patientId", "serviceType", "shift", "specialNeeds" FROM "Evaluation";
DROP TABLE "Evaluation";
ALTER TABLE "new_Evaluation" RENAME TO "Evaluation";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "ProfessionalEscalation_conditionCode_key" ON "ProfessionalEscalation"("conditionCode");
