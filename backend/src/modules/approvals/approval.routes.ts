import {
  Prisma,
  PrismaClient,
} from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { batchDecisionSchema } from "./approval.schemas.js";
import {
  requireDemoAuth,
  requireDemoRole,
  roleForReviewStage,
} from "../../middleware/demo-role.js";
import {
  getApprovalTransition,
  getCandidateCorrectionApprovalStatus,
  getSubmissionStatus,
} from "./approval.transitions.js";
import { candidateRejectionSchema } from "./candidate-rejection.schema.js";
import {
  candidateCorrectionReviewSchema,
  candidateCorrectionSchema,
} from "./candidate-correction.schema.js";
import { createCertificateNumber } from "../certificates/certificate-number.js";
import { assessCandidate } from "../batches/qualification.js";
import { normalizePhone } from "../candidates/phone.js";

const batchDetailInclude = {
  course: { select: { id: true, code: true, name: true } },
  ruleVersion: {
    select: {
      version: true,
      minimumAttendance: true,
      minimumMarks: true,
      minimumPracticalMark: true,
    },
  },
  candidates: {
    include: {
      rejections: {
        where: { resolvedAt: null },
        orderBy: { createdAt: "desc" as const },
        take: 1,
      },
    },
    orderBy: { createdAt: "asc" as const },
  },
  approvals: { orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.TrainingBatchInclude;

type BatchDetail = Prisma.TrainingBatchGetPayload<{
  include: typeof batchDetailInclude;
}>;

function isTransitionConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" || error.code === "P2002")
  );
}

function validationDetails(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.map(String).join("."),
    message: issue.message,
  }));
}

function qualificationReasons(value: Prisma.JsonValue): string[] {
  if (
    !Array.isArray(value) ||
    !value.every((reason): reason is string => typeof reason === "string")
  ) {
    throw new Error("Stored candidate qualification reasons are invalid.");
  }

  return value;
}

function pathId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function batchDetailResponse(batch: BatchDetail) {
  return {
    id: batch.id,
    status: batch.status,
    centerId: batch.centerId,
    sourceFileName: batch.sourceFileName,
    createdAt: batch.createdAt,
    updatedAt: batch.updatedAt,
    course: batch.course,
    ruleVersion: {
      version: batch.ruleVersion.version,
      minimumAttendance: Number(batch.ruleVersion.minimumAttendance),
      minimumMarks: batch.ruleVersion.minimumMarks,
      minimumPracticalMark: batch.ruleVersion.minimumPracticalMark,
    },
    candidates: batch.candidates.map((candidate) => ({
      id: candidate.id,
      fullName: candidate.fullName,
      phone: candidate.phone,
      attendance: Number(candidate.attendance),
      marks: candidate.marks,
      practicalMark: candidate.practicalMark,
      qualified: candidate.qualified,
      qualificationReasons: qualificationReasons(candidate.qualificationReasons),
      correctionStatus: candidate.correctionStatus,
      rejection: candidate.rejections[0] ?? null,
    })),
    approvals: batch.approvals,
  };
}

export function createApprovalRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/", requireDemoAuth, async (_request, response) => {
    const batches = await prisma.trainingBatch.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        course: { select: { id: true, code: true, name: true } },
        ruleVersion: { select: { version: true } },
        _count: { select: { candidates: true, approvals: true } },
      },
    });

    response.json(
      batches.map((batch) => ({
        id: batch.id,
        status: batch.status,
        centerId: batch.centerId,
        createdAt: batch.createdAt,
        updatedAt: batch.updatedAt,
        course: batch.course,
        ruleVersion: batch.ruleVersion,
        candidateCount: batch._count.candidates,
        approvalCount: batch._count.approvals,
      })),
    );
  });

  router.get(
    "/corrections",
    requireDemoRole("TRAINING_CENTRE"),
    async (_request, response) => {
      const candidates = await prisma.candidate.findMany({
        where: {
          correctionStatus: "REJECTED",
          rejections: { some: { resolvedAt: null } },
        },
        orderBy: { createdAt: "asc" },
        include: {
          batch: {
            include: {
              course: { select: { code: true, name: true } },
              ruleVersion: {
                select: {
                  minimumAttendance: true,
                  minimumMarks: true,
                  minimumPracticalMark: true,
                },
              },
            },
          },
          rejections: {
            where: { resolvedAt: null },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      });

      response.json(
        candidates.flatMap((candidate) => {
          const rejection = candidate.rejections[0];
          if (!rejection) {
            return [];
          }
          return [{
            batch: {
              id: candidate.batch.id,
              centerId: candidate.batch.centerId,
              course: candidate.batch.course,
              ruleVersion: {
                minimumAttendance: Number(
                  candidate.batch.ruleVersion.minimumAttendance,
                ),
                minimumMarks: candidate.batch.ruleVersion.minimumMarks,
                minimumPracticalMark:
                  candidate.batch.ruleVersion.minimumPracticalMark,
              },
            },
            candidate: {
              id: candidate.id,
              fullName: candidate.fullName,
              phone: candidate.phone,
              attendance: Number(candidate.attendance),
              marks: candidate.marks,
              practicalMark: candidate.practicalMark,
              qualified: candidate.qualified,
              qualificationReasons: qualificationReasons(
                candidate.qualificationReasons,
              ),
            },
            rejection: {
              stage: rejection.stage,
              reason: rejection.reason,
              createdAt: rejection.createdAt,
            },
          }];
        }),
      );
    },
  );

  router.get("/:batchId", requireDemoAuth, async (request, response) => {
    const batchId = pathId(request.params.batchId);
    if (!batchId) {
      response.status(400).json({ error: "INVALID_BATCH_ID" });
      return;
    }

    const batch = await prisma.trainingBatch.findUnique({
      where: { id: batchId },
      include: batchDetailInclude,
    });

    if (!batch) {
      response.status(404).json({
        error: "BATCH_NOT_FOUND",
        message: "The requested batch does not exist.",
      });
      return;
    }
    response.json(batchDetailResponse(batch));
  });

  router.post(
    "/:batchId/candidates/:candidateId/rejection",
    requireDemoRole("DISTRICT_OFFICER", "STATE_OFFICER"),
    async (request, response) => {
      const batchId = pathId(request.params.batchId);
      const candidateId = pathId(request.params.candidateId);
      if (!batchId || !candidateId) {
        response.status(400).json({ error: "INVALID_CANDIDATE_OR_BATCH_ID" });
        return;
      }

      const input = candidateRejectionSchema.safeParse(request.body);
      if (!input.success) {
        response.status(400).json({
          error: "INVALID_INPUT",
          details: input.error.issues.map((issue) => ({
            field: issue.path.map(String).join("."),
            message: issue.message,
          })),
        });
        return;
      }

      const requiredRole = roleForReviewStage(input.data.stage);
      const user = request.demoUser;
      if (!user) {
        response.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
        return;
      }
      if (user.role !== requiredRole) {
        response.status(403).json({
          error: "DEMO_ROLE_REQUIRED",
          message: `This action requires the ${requiredRole} demo role.`,
          allowedRoles: [requiredRole],
        });
        return;
      }
      const actorId = user.email;

      try {
        const result = await prisma.$transaction(
          async (transaction) => {
            const batch = await transaction.trainingBatch.findUnique({
              where: { id: batchId },
              select: { status: true },
            });
            if (!batch) {
              return { kind: "not-found" as const };
            }

            const expectedStatus =
              input.data.stage === "DISTRICT"
                ? "DISTRICT_REVIEW"
                : "STATE_REVIEW";
            const candidate = await transaction.candidate.findFirst({
              where: { id: candidateId, batchId },
              include: {
                rejections: {
                  where: { resolvedAt: null },
                  select: { id: true },
                },
              },
            });
            if (!candidate) {
              return { kind: "candidate-not-found" as const };
            }
            const correctionStatus =
              input.data.stage === "DISTRICT"
                ? "DISTRICT_REVIEW"
                : "STATE_REVIEW";
            const isInitialBatchReview =
              candidate.correctionStatus === "NOT_REQUIRED" &&
              batch.status === expectedStatus;
            const isCorrectionReview =
              candidate.correctionStatus === correctionStatus;
            if (
              (!isInitialBatchReview && !isCorrectionReview) ||
              candidate.rejections.length > 0
            ) {
              return { kind: "conflict" as const };
            }

            const rejection = await transaction.candidateRejection.create({
              data: {
                candidateId,
                batchId,
                actorId,
                stage: input.data.stage,
                reason: input.data.reason,
              },
            });
            await transaction.candidate.update({
              where: { id: candidateId },
              data: { correctionStatus: "REJECTED" },
            });
            await transaction.auditEvent.create({
              data: {
                aggregate: "CANDIDATE",
                aggregateId: candidateId,
                actorId,
                action: "CANDIDATE_REJECTED",
                details: {
                  batchId,
                  stage: input.data.stage,
                  reason: input.data.reason,
                },
              },
            });
            return { kind: "ok" as const, rejection };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );

        if (result.kind === "not-found") {
          response.status(404).json({ error: "BATCH_NOT_FOUND" });
          return;
        }
        if (result.kind === "candidate-not-found") {
          response.status(404).json({ error: "CANDIDATE_NOT_FOUND" });
          return;
        }
        if (result.kind === "conflict") {
          response.status(409).json({
            error: "CANDIDATE_REJECTION_STAGE_CLOSED",
            message: "Candidates can only be rejected during their active review stage.",
          });
          return;
        }

        response.status(201).json({ rejection: result.rejection });
      } catch (error) {
        if (isTransitionConflict(error)) {
          response.status(409).json({
            error: "CANDIDATE_ALREADY_REJECTED",
            message: "This candidate already has an active rejection.",
          });
          return;
        }
        throw error;
      }
    },
  );

  router.post(
    "/:batchId/candidates/:candidateId/correction",
    requireDemoRole("TRAINING_CENTRE"),
    async (request, response) => {
      const batchId = pathId(request.params.batchId);
      const candidateId = pathId(request.params.candidateId);
      if (!batchId || !candidateId) {
        response.status(400).json({ error: "INVALID_CANDIDATE_OR_BATCH_ID" });
        return;
      }

      const input = candidateCorrectionSchema.safeParse(request.body);
      if (!input.success) {
        response.status(400).json({
          error: "INVALID_INPUT",
          details: validationDetails(input.error),
        });
        return;
      }
      const actorId = request.demoUser?.email;
      if (!actorId) {
        response.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
        return;
      }

      const result = await prisma.$transaction(
        async (transaction) => {
          const candidate = await transaction.candidate.findFirst({
            where: { id: candidateId, batchId },
            include: {
              batch: { include: { ruleVersion: true } },
              rejections: {
                where: { resolvedAt: null },
                orderBy: { createdAt: "desc" },
                take: 1,
              },
            },
          });
          if (!candidate) {
            return { kind: "candidate-not-found" as const };
          }
          if (
            candidate.correctionStatus !== "REJECTED" ||
            candidate.rejections.length === 0
          ) {
            return { kind: "correction-not-available" as const };
          }

          const assessment = assessCandidate(input.data, {
            minimumAttendance: Number(
              candidate.batch.ruleVersion.minimumAttendance,
            ),
            minimumMarks: candidate.batch.ruleVersion.minimumMarks,
            minimumPracticalMark:
              candidate.batch.ruleVersion.minimumPracticalMark,
          });
          const now = new Date();
          const resolved = await transaction.candidateRejection.updateMany({
            where: { candidateId, resolvedAt: null },
            data: { resolvedAt: now },
          });
          if (resolved.count !== 1) {
            return { kind: "correction-not-available" as const };
          }

          const updated = await transaction.candidate.update({
            where: { id: candidateId },
            data: {
              fullName: input.data.fullName,
              phone: input.data.phone,
              phoneNormalized: normalizePhone(input.data.phone),
              attendance: input.data.attendance,
              marks: input.data.marks,
              practicalMark: input.data.practicalMark ?? null,
              qualified: assessment.qualified,
              qualificationReasons: assessment.reasons,
              correctionStatus: "DISTRICT_REVIEW",
            },
          });
          const changedFields = [
            ...(candidate.fullName !== input.data.fullName ? ["fullName"] : []),
            ...(candidate.phone !== input.data.phone ? ["phone"] : []),
            ...(Number(candidate.attendance) !== input.data.attendance
              ? ["attendance"]
              : []),
            ...(candidate.marks !== input.data.marks ? ["marks"] : []),
            ...(candidate.practicalMark !== (input.data.practicalMark ?? null)
              ? ["practicalMark"]
              : []),
          ];
          await transaction.auditEvent.create({
            data: {
              aggregate: "CANDIDATE",
              aggregateId: candidateId,
              actorId,
              action: "CANDIDATE_CORRECTION_SUBMITTED",
              details: {
                batchId,
                changedFields,
                correctionStatus: "DISTRICT_REVIEW",
              },
            },
          });
          return {
            kind: "ok" as const,
            candidate: updated,
            qualified: assessment.qualified,
            qualificationReasons: assessment.reasons,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      if (result.kind === "candidate-not-found") {
        response.status(404).json({ error: "CANDIDATE_NOT_FOUND" });
        return;
      }
      if (result.kind === "correction-not-available") {
        response.status(409).json({
          error: "CANDIDATE_CORRECTION_NOT_AVAILABLE",
          message: "This candidate does not have an unresolved rejection.",
        });
        return;
      }

      response.json({
        correctionStatus: result.candidate.correctionStatus,
        qualified: result.qualified,
        qualificationReasons: result.qualificationReasons,
      });
    },
  );

  router.post(
    "/:batchId/candidates/:candidateId/correction-approval",
    requireDemoRole("DISTRICT_OFFICER", "STATE_OFFICER"),
    async (request, response) => {
      const batchId = pathId(request.params.batchId);
      const candidateId = pathId(request.params.candidateId);
      if (!batchId || !candidateId) {
        response.status(400).json({ error: "INVALID_CANDIDATE_OR_BATCH_ID" });
        return;
      }

      const input = candidateCorrectionReviewSchema.safeParse(request.body);
      if (!input.success) {
        response.status(400).json({
          error: "INVALID_INPUT",
          details: validationDetails(input.error),
        });
        return;
      }
      const user = request.demoUser;
      if (!user) {
        response.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
        return;
      }
      const requiredRole = roleForReviewStage(input.data.stage);
      if (user.role !== requiredRole) {
        response.status(403).json({
          error: "DEMO_ROLE_REQUIRED",
          message: `This action requires the ${requiredRole} demo role.`,
          allowedRoles: [requiredRole],
        });
        return;
      }

      const result = await prisma.$transaction(
        async (transaction) => {
          const candidate = await transaction.candidate.findFirst({
            where: { id: candidateId, batchId },
            include: {
              batch: { select: { status: true, courseId: true } },
            },
          });
          if (!candidate) {
            return { kind: "candidate-not-found" as const };
          }
          const correctionStatus = getCandidateCorrectionApprovalStatus(
            candidate.correctionStatus,
            input.data.stage,
          );
          if (!correctionStatus) {
            return { kind: "conflict" as const };
          }

          await transaction.candidate.update({
            where: { id: candidateId },
            data: { correctionStatus },
          });
          await transaction.auditEvent.create({
            data: {
              aggregate: "CANDIDATE",
              aggregateId: candidateId,
              actorId: user.email,
              action: "CANDIDATE_CORRECTION_APPROVED",
              details: {
                batchId,
                stage: input.data.stage,
                correctionStatus,
              },
            },
          });

          let certificateNo: string | null = null;
          if (
            correctionStatus === "APPROVED" &&
            candidate.qualified &&
            candidate.batch.status === "APPROVED"
          ) {
            const existing = await transaction.certificate.findFirst({
              where: {
                candidateId,
                courseId: candidate.batch.courseId,
                status: "VALID",
              },
              select: { certificateNo: true },
            });
            if (!existing) {
              certificateNo = createCertificateNumber();
              await transaction.certificate.create({
                data: {
                  certificateNo,
                  candidateId,
                  courseId: candidate.batch.courseId,
                },
              });
              await transaction.auditEvent.create({
                data: {
                  aggregate: "CANDIDATE",
                  aggregateId: candidateId,
                  actorId: user.email,
                  action: "CERTIFICATE_ISSUED",
                  details: { batchId, certificateNo },
                },
              });
            } else {
              certificateNo = existing.certificateNo;
            }
          }
          return { kind: "ok" as const, correctionStatus, certificateNo };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      if (result.kind === "candidate-not-found") {
        response.status(404).json({ error: "CANDIDATE_NOT_FOUND" });
        return;
      }
      if (result.kind === "conflict") {
        response.status(409).json({
          error: "CANDIDATE_NOT_AWAITING_REVIEW",
          message: "This candidate is not awaiting this review stage.",
        });
        return;
      }
      response.json({
        correctionStatus: result.correctionStatus,
        certificateNo: result.certificateNo,
      });
    },
  );

  router.post(
    "/:batchId/submit",
    requireDemoRole("TRAINING_CENTRE"),
    async (request, response) => {
    const actorId = request.demoUser?.email;
    if (!actorId) {
      response.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
      return;
    }

    const batchId = pathId(request.params.batchId);
    if (!batchId) {
      response.status(400).json({ error: "INVALID_BATCH_ID" });
      return;
    }

    try {
      const result = await prisma.$transaction(
        async (transaction) => {
          const current = await transaction.trainingBatch.findUnique({
            where: { id: batchId },
            select: { status: true },
          });
          if (!current) {
            return { kind: "not-found" as const };
          }

          const nextStatus = getSubmissionStatus(current.status);
          if (!nextStatus) {
            return { kind: "conflict" as const, status: current.status };
          }

          const updated = await transaction.trainingBatch.updateMany({
            where: { id: batchId, status: current.status },
            data: { status: nextStatus },
          });
          if (updated.count !== 1) {
            return { kind: "conflict" as const, status: current.status };
          }

          await transaction.auditEvent.create({
            data: {
              aggregate: "TRAINING_BATCH",
              aggregateId: batchId,
              actorId,
              action: "BATCH_SUBMITTED",
              details: { from: current.status, to: nextStatus },
            },
          });

          return { kind: "ok" as const, status: nextStatus };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      if (result.kind === "not-found") {
        response.status(404).json({
          error: "BATCH_NOT_FOUND",
          message: "The requested batch does not exist.",
        });
        return;
      }
      if (result.kind === "conflict") {
        response.status(409).json({
          error: "BATCH_CANNOT_BE_SUBMITTED",
          message: `A batch in ${result.status} status cannot be submitted.`,
        });
        return;
      }

      response.json({ status: result.status });
    } catch (error) {
      if (isTransitionConflict(error)) {
        response.status(409).json({
          error: "BATCH_TRANSITION_CONFLICT",
          message: "The batch changed during submission. Refresh and retry.",
        });
        return;
      }

      throw error;
    }
  });

  router.post(
    "/:batchId/decisions",
    requireDemoRole("DISTRICT_OFFICER", "STATE_OFFICER"),
    async (request, response) => {
      const batchId = pathId(request.params.batchId);
      if (!batchId) {
        response.status(400).json({ error: "INVALID_BATCH_ID" });
        return;
      }

      const input = batchDecisionSchema.safeParse(request.body);
      if (!input.success) {
        response.status(400).json({
          error: "INVALID_INPUT",
          details: validationDetails(input.error),
        });
        return;
      }
      const requiredRole = roleForReviewStage(input.data.stage);
      const user = request.demoUser;
      if (!user) {
        response.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
        return;
      }
      if (user.role !== requiredRole) {
        response.status(403).json({
          error: "DEMO_ROLE_REQUIRED",
          message: `This decision requires the ${requiredRole} demo role.`,
          allowedRoles: [requiredRole],
        });
        return;
      }
      const actorId = user.email;

      try {
        const result = await prisma.$transaction(
        async (transaction) => {
          const current = await transaction.trainingBatch.findUnique({
            where: { id: batchId },
            select: { status: true, courseId: true },
          });
          if (!current) {
            return { kind: "not-found" as const };
          }

          const transition = getApprovalTransition(
            current.status,
            input.data.stage,
            input.data.decision,
          );
          if (!transition) {
            return { kind: "conflict" as const, status: current.status };
          }

          const updated = await transaction.trainingBatch.updateMany({
            where: { id: batchId, status: current.status },
            data: { status: transition.nextStatus },
          });
          if (updated.count !== 1) {
            return { kind: "conflict" as const, status: current.status };
          }

          const approval = await transaction.approval.create({
            data: {
              batchId,
              actorId,
              stage: transition.stage,
              decision: input.data.decision,
              reason: input.data.reason,
            },
          });

          if (transition.nextStatus === "APPROVED") {
            const eligibleCandidates = await transaction.candidate.findMany({
              where: {
                batchId,
                qualified: true,
                correctionStatus: { in: ["NOT_REQUIRED", "APPROVED"] },
                rejections: { none: { resolvedAt: null } },
              },
              select: { id: true },
            });
            if (eligibleCandidates.length > 0) {
              const issuedAt = new Date();
              await transaction.certificate.createMany({
                data: eligibleCandidates.map((candidate) => ({
                  certificateNo: createCertificateNumber(issuedAt.getFullYear()),
                  candidateId: candidate.id,
                  courseId: current.courseId,
                  issuedAt,
                })),
              });
            }
            await transaction.auditEvent.create({
              data: {
                aggregate: "TRAINING_BATCH",
                aggregateId: batchId,
                actorId,
                action: "CERTIFICATES_ISSUED",
                details: { count: eligibleCandidates.length },
              },
            });
          }

          await transaction.auditEvent.create({
            data: {
              aggregate: "TRAINING_BATCH",
              aggregateId: batchId,
              actorId,
              action: "BATCH_REVIEW_DECIDED",
              details: {
                stage: transition.stage,
                decision: input.data.decision,
                reason: input.data.reason ?? null,
                from: current.status,
                to: transition.nextStatus,
              },
            },
          });

          return {
            kind: "ok" as const,
            approval,
            status: transition.nextStatus,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

        if (result.kind === "not-found") {
          response.status(404).json({
            error: "BATCH_NOT_FOUND",
            message: "The requested batch does not exist.",
          });
          return;
        }
        if (result.kind === "conflict") {
          response.status(409).json({
            error: "BATCH_NOT_IN_REVIEW",
            message: `A batch in ${result.status} status has no pending approval decision.`,
          });
          return;
        }

        response.status(201).json({
          status: result.status,
          approval: result.approval,
        });
      } catch (error) {
        if (isTransitionConflict(error)) {
          response.status(409).json({
            error: "BATCH_TRANSITION_CONFLICT",
            message: "The batch changed during review. Refresh and retry.",
          });
          return;
        }

        throw error;
      }
    },
  );

  return router;
}
