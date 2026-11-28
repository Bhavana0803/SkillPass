import { z } from "zod";

export const batchDecisionSchema = z
  .object({
    stage: z.enum(["DISTRICT", "STATE"]),
    decision: z.enum(["APPROVE", "REJECT", "REQUEST_CHANGES"]),
    reason: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((decision, context) => {
    if (decision.decision !== "APPROVE" && !decision.reason) {
      context.addIssue({
        code: "custom",
        path: ["reason"],
        message: "A reason is required when rejecting or requesting changes.",
      });
    }
  });
