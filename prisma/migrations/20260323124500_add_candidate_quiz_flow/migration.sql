-- AlterTable
ALTER TABLE "Candidate" ADD COLUMN "interviewDate" DATETIME;
ALTER TABLE "Candidate" ADD COLUMN "interviewNotes" TEXT;

-- CreateTable
CREATE TABLE "CandidateQuizAttempt" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "candidateId" INTEGER NOT NULL,
    "professionalType" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "questionOrder" TEXT NOT NULL,
    "optionOrder" TEXT NOT NULL,
    "sentAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" DATETIME,
    "completedAt" DATETIME,
    "expiredAt" DATETIME,
    "correctCount" INTEGER,
    "totalQuestions" INTEGER NOT NULL DEFAULT 10,
    "percentage" REAL,
    "passed" BOOLEAN,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CandidateQuizAttempt_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Candidate" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CandidateQuizAnswer" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "attemptId" INTEGER NOT NULL,
    "questionKey" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "selectedOptionKey" TEXT NOT NULL,
    "selectedOptionText" TEXT NOT NULL,
    "correctOptionKey" TEXT NOT NULL,
    "correctOptionText" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "explanation" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CandidateQuizAnswer_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "CandidateQuizAttempt" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "CandidateQuizAttempt_token_key" ON "CandidateQuizAttempt"("token");
CREATE INDEX "CandidateQuizAttempt_candidateId_createdAt_idx" ON "CandidateQuizAttempt"("candidateId", "createdAt");
CREATE INDEX "CandidateQuizAttempt_status_idx" ON "CandidateQuizAttempt"("status");
CREATE UNIQUE INDEX "CandidateQuizAnswer_attemptId_questionKey_key" ON "CandidateQuizAnswer"("attemptId", "questionKey");
CREATE INDEX "CandidateQuizAnswer_attemptId_idx" ON "CandidateQuizAnswer"("attemptId");
