import { z } from "zod";

export const candidateRejectionSchema = z
  .object({
    stage: z.enum(["DISTRICT", "STATE"]),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();
