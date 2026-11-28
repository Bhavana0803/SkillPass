import { Prisma, PrismaClient } from "@prisma/client";
import { Router } from "express";
import {
  courseRuleInputSchema,
  createCourseInputSchema,
  type CourseRuleInput,
} from "./course.schemas.js";
import { requireDemoRole } from "../../middleware/demo-role.js";

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

function isRuleVersionConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2002" || error.code === "P2034")
  );
}

function ruleResponse(rule: {
  id: string;
  version: number;
  minimumAttendance: Prisma.Decimal;
  minimumMarks: number;
  minimumPracticalMark: number | null;
  effectiveAt: Date;
}) {
  return {
    id: rule.id,
    version: rule.version,
    minimumAttendance: Number(rule.minimumAttendance),
    minimumMarks: rule.minimumMarks,
    minimumPracticalMark: rule.minimumPracticalMark,
    effectiveAt: rule.effectiveAt,
  };
}

function courseResponse(course: {
  id: string;
  name: string;
  code: string;
  ruleVersions: Array<{
    id: string;
    version: number;
    minimumAttendance: Prisma.Decimal;
    minimumMarks: number;
    minimumPracticalMark: number | null;
    effectiveAt: Date;
  }>;
}) {
  return {
    id: course.id,
    name: course.name,
    code: course.code,
    currentRule: course.ruleVersions[0]
      ? ruleResponse(course.ruleVersions[0])
      : null,
  };
}

function validationDetails(error: { issues: Array<{ path: PropertyKey[]; message: string }> }) {
  return error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));
}

function ruleData(rule: CourseRuleInput) {
  return {
    minimumAttendance: rule.minimumAttendance,
    minimumMarks: rule.minimumMarks,
    minimumPracticalMark: rule.minimumPracticalMark ?? null,
  };
}

function pathId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function createCourseRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/", async (_request, response) => {
    const courses = await prisma.course.findMany({
      orderBy: { code: "asc" },
      include: {
        ruleVersions: {
          orderBy: { version: "desc" },
          take: 1,
        },
      },
    });

    response.json(courses.map(courseResponse));
  });

  router.post("/", requireDemoRole("STATE_OFFICER"), async (request, response) => {
    const actorId = request.demoUser?.email;
    if (!actorId) {
      response.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
      return;
    }

    const input = createCourseInputSchema.safeParse(request.body);
    if (!input.success) {
      response.status(400).json({
        error: "INVALID_INPUT",
        details: validationDetails(input.error),
      });
      return;
    }

    try {
      const course = await prisma.$transaction(async (transaction) => {
        const created = await transaction.course.create({
          data: {
            name: input.data.name,
            code: input.data.code,
            ruleVersions: {
              create: {
                version: 1,
                ...ruleData(input.data.rule),
              },
            },
          },
          include: {
            ruleVersions: {
              orderBy: { version: "desc" },
              take: 1,
            },
          },
        });

        await transaction.auditEvent.create({
          data: {
            aggregate: "COURSE",
            aggregateId: created.id,
            actorId,
            action: "COURSE_CREATED",
            details: { code: created.code, initialRuleVersion: 1 },
          },
        });

        return created;
      });

      response.status(201).json(courseResponse(course));
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        response.status(409).json({
          error: "COURSE_CODE_EXISTS",
          message: "A course with this code already exists.",
        });
        return;
      }

      throw error;
    }
  });

  router.get("/:courseId/rules", async (request, response) => {
    const courseId = pathId(request.params.courseId);
    if (!courseId) {
      response.status(400).json({ error: "INVALID_COURSE_ID" });
      return;
    }

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        ruleVersions: {
          orderBy: { version: "desc" },
        },
      },
    });

    if (!course) {
      response.status(404).json({
        error: "COURSE_NOT_FOUND",
        message: "The requested course does not exist.",
      });
      return;
    }

    response.json(course.ruleVersions.map(ruleResponse));
  });

  router.post(
    "/:courseId/rules",
    requireDemoRole("STATE_OFFICER"),
    async (request, response) => {
      const actorId = request.demoUser?.email;
      if (!actorId) {
        response.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
        return;
      }

      const courseId = pathId(request.params.courseId);
      if (!courseId) {
        response.status(400).json({ error: "INVALID_COURSE_ID" });
        return;
      }

      const input = courseRuleInputSchema.safeParse(request.body);
      if (!input.success) {
        response.status(400).json({
          error: "INVALID_INPUT",
          details: validationDetails(input.error),
        });
        return;
      }

      try {
        const rule = await prisma.$transaction(
          async (transaction) => {
            const course = await transaction.course.findUnique({
              where: { id: courseId },
              select: { id: true },
            });
            if (!course) {
              return null;
            }

            const previous = await transaction.courseRuleVersion.findFirst({
              where: { courseId: course.id },
              orderBy: { version: "desc" },
              select: { version: true },
            });
            const version = (previous?.version ?? 0) + 1;
            const created = await transaction.courseRuleVersion.create({
              data: {
                courseId: course.id,
                version,
                ...ruleData(input.data),
              },
            });

            await transaction.auditEvent.create({
              data: {
                aggregate: "COURSE",
                aggregateId: course.id,
                actorId,
                action: "COURSE_RULE_VERSION_CREATED",
                details: { version },
              },
            });

            return created;
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );

        if (!rule) {
          response.status(404).json({
            error: "COURSE_NOT_FOUND",
            message: "The requested course does not exist.",
          });
          return;
        }

        response.status(201).json(ruleResponse(rule));
      } catch (error) {
        if (isRuleVersionConflict(error)) {
          response.status(409).json({
            error: "RULE_VERSION_CONFLICT",
            message: "A rule update conflicted with another update. Retry it.",
          });
          return;
        }

        throw error;
      }
    },
  );

  return router;
}
