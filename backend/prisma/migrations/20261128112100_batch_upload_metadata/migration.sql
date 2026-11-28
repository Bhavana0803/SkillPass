ALTER TABLE "TrainingBatch"
ADD COLUMN "sourceFileName" TEXT,
ADD COLUMN "sourceFilePath" TEXT;

ALTER TABLE "Candidate"
ADD COLUMN "qualificationReasons" JSONB NOT NULL DEFAULT '[]'::jsonb;
