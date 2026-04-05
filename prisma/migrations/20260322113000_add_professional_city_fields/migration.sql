ALTER TABLE "Professional" ADD COLUMN "city" TEXT;
ALTER TABLE "Professional" ADD COLUMN "acceptedCities" TEXT NOT NULL DEFAULT '[]';
