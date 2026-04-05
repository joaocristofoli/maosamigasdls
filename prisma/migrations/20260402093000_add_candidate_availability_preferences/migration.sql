ALTER TABLE "Candidate"
ADD COLUMN IF NOT EXISTS "preferredHours" TEXT,
ADD COLUMN IF NOT EXISTS "unavailableDates" TEXT;
