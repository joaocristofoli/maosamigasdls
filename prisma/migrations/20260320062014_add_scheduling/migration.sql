-- AlterTable
ALTER TABLE "Patient" ADD COLUMN "excludeDates" TEXT;
ALTER TABLE "Patient" ADD COLUMN "monthlyValue" REAL;
ALTER TABLE "Patient" ADD COLUMN "paymentDay" INTEGER;
ALTER TABLE "Patient" ADD COLUMN "paymentType" TEXT;
ALTER TABLE "Patient" ADD COLUMN "scheduleDays" TEXT;
ALTER TABLE "Patient" ADD COLUMN "scheduleNotes" TEXT;

-- AlterTable
ALTER TABLE "Professional" ADD COLUMN "availableHours" TEXT;
ALTER TABLE "Professional" ADD COLUMN "preferredHours" TEXT;
ALTER TABLE "Professional" ADD COLUMN "unavailableDates" TEXT;

-- CreateTable
CREATE TABLE "Shift" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "patientId" INTEGER NOT NULL,
    "professionalId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "hours" REAL NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Shift_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Shift_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "Professional" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "patientId" INTEGER NOT NULL,
    "dueDate" TEXT NOT NULL,
    "value" REAL NOT NULL,
    "status" TEXT NOT NULL,
    "paidAt" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
