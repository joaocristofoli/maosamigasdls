-- AlterTable
ALTER TABLE "Proposal" ADD COLUMN "contractType" TEXT;
ALTER TABLE "Proposal" ADD COLUMN "discount" REAL;
ALTER TABLE "Proposal" ADD COLUMN "paymentMethod" TEXT;
ALTER TABLE "Proposal" ADD COLUMN "paymentPeriod" TEXT;
ALTER TABLE "Proposal" ADD COLUMN "pricingBreakdown" TEXT;
ALTER TABLE "Proposal" ADD COLUMN "selectedServices" TEXT;

-- CreateTable
CREATE TABLE "PricingConfig" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "baseValues" TEXT NOT NULL DEFAULT '{}',
    "additionals" TEXT NOT NULL DEFAULT '{}',
    "marginConfig" TEXT NOT NULL DEFAULT '{}',
    "hourlyFactors" TEXT NOT NULL DEFAULT '{}',
    "paymentFees" TEXT NOT NULL DEFAULT '[]',
    "miniCosts" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ServiceType" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "baseHours" REAL,
    "fixedValue" REAL,
    "usePricing" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceType_code_key" ON "ServiceType"("code");
