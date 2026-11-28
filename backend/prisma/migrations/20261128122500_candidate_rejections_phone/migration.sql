ALTER TABLE "Candidate"
ADD COLUMN "phoneNormalized" TEXT NOT NULL DEFAULT '';

UPDATE "Candidate"
SET "phoneNormalized" = regexp_replace("phone", '[^0-9]', '', 'g');

ALTER TABLE "Candidate"
ALTER COLUMN "phoneNormalized" DROP DEFAULT;

CREATE INDEX "Candidate_phoneNormalized_idx"
ON "Candidate"("phoneNormalized");

CREATE TABLE "CandidateRejection" (
  "id" TEXT NOT NULL,
  "candidateId" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "stage" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CandidateRejection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CandidateRejection_candidateId_key"
ON "CandidateRejection"("candidateId");

CREATE INDEX "CandidateRejection_batchId_stage_createdAt_idx"
ON "CandidateRejection"("batchId", "stage", "createdAt");

ALTER TABLE "CandidateRejection"
ADD CONSTRAINT "CandidateRejection_candidateId_fkey"
FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CandidateRejection"
ADD CONSTRAINT "CandidateRejection_batchId_fkey"
FOREIGN KEY ("batchId") REFERENCES "TrainingBatch"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

WITH eligible AS (
  SELECT
    c."id" AS "candidateId",
    c."batchId",
    b."courseId",
    md5(c."id" || ':' || clock_timestamp()::text || random()::text) AS "uniquePart"
  FROM "Candidate" c
  JOIN "TrainingBatch" b ON b."id" = c."batchId"
  LEFT JOIN "CandidateRejection" r ON r."candidateId" = c."id"
  WHERE b."status" = 'APPROVED'
    AND c."qualified" = TRUE
    AND r."candidateId" IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM "Certificate" existing
      WHERE existing."candidateId" = c."id"
        AND existing."courseId" = b."courseId"
        AND existing."status" = 'VALID'
    )
),
inserted AS (
  INSERT INTO "Certificate" (
    "id",
    "certificateNo",
    "candidateId",
    "courseId"
  )
  SELECT
    'migration-' || "uniquePart",
    'SP-' || to_char(CURRENT_DATE, 'YYYY') || '-' || upper(substr("uniquePart", 1, 12)),
    "candidateId",
    "courseId"
  FROM eligible
  RETURNING "candidateId"
)
INSERT INTO "AuditEvent" (
  "id",
  "aggregate",
  "aggregateId",
  "actorId",
  "action",
  "details"
)
SELECT
  'migration-' || md5(b."id" || clock_timestamp()::text || random()::text),
  'TRAINING_BATCH',
  b."id",
  NULL,
  'CERTIFICATES_ISSUED',
  jsonb_build_object('count', count(*))
FROM inserted i
JOIN "Candidate" c ON c."id" = i."candidateId"
JOIN "TrainingBatch" b ON b."id" = c."batchId"
GROUP BY b."id";
