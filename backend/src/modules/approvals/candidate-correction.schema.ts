import { z } from "zod";
import { candidateRowSchema } from "../batches/batch.schemas.js";

export const candidateCorrectionSchema = candidateRowSchema;

export const candidateCorrectionReviewSchema = z
  .object({
    stage: z.enum(["DISTRICT", "STATE"]),
  })
  .strict();
