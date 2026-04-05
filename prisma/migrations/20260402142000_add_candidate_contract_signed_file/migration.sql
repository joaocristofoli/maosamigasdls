ALTER TABLE "CandidateContract"
  ADD COLUMN "signedFileOriginalName" TEXT,
  ADD COLUMN "signedFileStoragePath" TEXT,
  ADD COLUMN "signedFileMimeType" TEXT,
  ADD COLUMN "signedFileSizeBytes" INTEGER,
  ADD COLUMN "signedFileUploadedAt" TIMESTAMP(3);
