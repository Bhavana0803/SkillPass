import { z } from "zod";

export const candidateRowSchema = z
  .object({
    fullName: z.string().trim().min(1).max(200),
    phone: z.string().trim().regex(/^\+?[0-9()\-\s]{7,20}$/),
    attendance: z
      .number()
      .finite()
      .min(0)
      .max(100)
      .refine((value) => Math.round(value * 100) / 100 === value, {
        message: "Use no more than two decimal places.",
      }),
    marks: z.number().int().nonnegative(),
    practicalMark: z.number().int().nonnegative().optional(),
  })
  .strict();

export const batchImportFieldsSchema = z
  .object({
    courseId: z.string().trim().min(1),
    centerId: z.string().trim().min(1).max(80),
  })
  .strict();

export type CandidateRow = z.infer<typeof candidateRowSchema>;
