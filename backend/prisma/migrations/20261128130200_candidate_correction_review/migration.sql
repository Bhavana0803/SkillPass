CREATE TYPE "CandidateCorrectionStatus" AS ENUM (
  'NOT_REQUIRED',
  'REJECTED',
  'DISTRICT_REVIEW',
  'STATE_REVIEW',
  'APPROVED'
);

ALTER TABLE "Candidate"
ADD COLUMN "correctionStatus" "CandidateCorrectionStatus" NOT NULL DEFAULT 'NOT_REQUIRED';

ALTER TABLE "CandidateRejection"
ADD COLUMN "resolvedAt" TIMESTAMP(3);

DROP INDEX "CandidateRejection_candidateId_key";

CREATE INDEX "CandidateRejection_candidateId_resolvedAt_idx"
ON "CandidateRejection"("candidateId", "resolvedAt");

UPDATE "Candidate"
SET "correctionStatus" = 'REJECTED'
WHERE EXISTS (
  SELECT 1
  FROM "CandidateRejection" rejection
  WHERE rejection."candidateId" = "Candidate"."id"
    AND rejection."resolvedAt" IS NULL
);
