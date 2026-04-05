ALTER TABLE "User" ADD COLUMN "city" TEXT;
ALTER TABLE "User" ADD COLUMN "address" TEXT;
ALTER TABLE "User" ADD COLUMN "assignedCities" TEXT DEFAULT '[]';

CREATE TABLE "EvaluationCase" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "leadId" INTEGER NOT NULL,
    "patientId" INTEGER,
    "city" TEXT NOT NULL,
    "assignedEvaluatorId" INTEGER,
    "evaluationId" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'DISPONIVEL',
    "assignedAt" DATETIME,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EvaluationCase_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "LeadRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EvaluationCase_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "EvaluationCase_assignedEvaluatorId_fkey" FOREIGN KEY ("assignedEvaluatorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "EvaluationCase_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "EvaluationCase_leadId_key" ON "EvaluationCase"("leadId");
CREATE UNIQUE INDEX "EvaluationCase_evaluationId_key" ON "EvaluationCase"("evaluationId");
