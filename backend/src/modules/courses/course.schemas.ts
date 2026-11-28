import { z } from "zod";

export const courseRuleInputSchema = z
  .object({
    minimumAttendance: z
      .number()
      .finite()
      .min(0)
      .max(100)
      .refine((value) => Math.round(value * 100) / 100 === value, {
        message: "Use no more than two decimal places.",
      }),
    minimumMarks: z.number().int().nonnegative(),
    minimumPracticalMark: z.number().int().nonnegative().nullable().optional(),
  })
  .strict();

export const createCourseInputSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2)
      .max(32)
      .regex(/^[A-Z0-9_-]+$/),
    rule: courseRuleInputSchema,
  })
  .strict();

export type CourseRuleInput = z.infer<typeof courseRuleInputSchema>;
