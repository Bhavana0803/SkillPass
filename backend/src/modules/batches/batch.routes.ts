import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import multer, { MulterError } from "multer";
import { z } from "zod";
import { batchImportFieldsSchema } from "./batch.schemas.js";
import { parseBatchCsv } from "./csv.js";
import { assessCandidate } from "./qualification.js";
import { normalizePhone } from "../candidates/phone.js";
import { requireDemoRole } from "../../middleware/demo-role.js";

export class UnsupportedBatchFileError extends Error {}

function isMissingFileError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

function isFileExistsError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}

function safeOriginalName(name: string): string {
  const leafName = basename(name.replace(/\\/g, "/"));
  const safeName = leafName.replace(/[^\w.-]/g, "_").slice(0, 128);
  return safeName || "batch.csv";
}

function validationDetails(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.map(String).join("."),
    message: issue.message,
  }));
}

export function createBatchRouter(
  prisma: PrismaClient,
  uploadDirectory: string,
) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (_request, file, callback) => {
      if (file.originalname.toLowerCase().endsWith(".csv")) {
        callback(null, true);
        return;
      }

      callback(new UnsupportedBatchFileError("Upload a CSV spreadsheet."));
    },
  });

  router.post(
    "/import",
    requireDemoRole("TRAINING_CENTRE"),
    upload.single("file"),
    async (request, response) => {
    const actorId = request.demoUser?.email;
    if (!actorId) {
      response.status(401).json({ error: "AUTHENTICATION_REQUIRED" });
      return;
    }

    if (!request.file) {
      response.status(400).json({
        error: "FILE_REQUIRED",
        message: "Choose a CSV file to upload.",
        },
      );
      return;
    }

    const fields = batchImportFieldsSchema.safeParse(request.body);
    if (!fields.success) {
      response.status(400).json({
        error: "INVALID_INPUT",
        details: validationDetails(fields.error),
      });
      return;
    }

    const parsedFile = parseBatchCsv(request.file.buffer);
    if (parsedFile.errors.length > 0) {
      response.status(422).json({
        error: "BATCH_VALIDATION_FAILED",
        errors: parsedFile.errors,
      });
      return;
    }

    const course = await prisma.course.findUnique({
      where: { id: fields.data.courseId },
      include: {
        ruleVersions: {
          orderBy: { version: "desc" },
          take: 1,
        },
      },
    });

    if (!course) {
      response.status(404).json({
        error: "COURSE_NOT_FOUND",
        message: "The selected course does not exist.",
      });
      return;
    }

    const currentRule = course.ruleVersions[0];
    if (!currentRule) {
      response.status(409).json({
        error: "COURSE_RULES_MISSING",
        message: "Add course qualifying rules before importing a batch.",
      });
      return;
    }

    const assessments = parsedFile.candidates.map((candidate) => ({
      candidate,
      ...assessCandidate(candidate, {
        minimumAttendance: Number(currentRule.minimumAttendance),
        minimumMarks: currentRule.minimumMarks,
        minimumPracticalMark: currentRule.minimumPracticalMark,
      }),
    }));
    const batchId = randomUUID();
    const storedFileName = `${batchId}.csv`;
    const storedFilePath = join(uploadDirectory, storedFileName);
    const sourceFileName = safeOriginalName(request.file.originalname);

    try {
      await mkdir(uploadDirectory, { recursive: true });
      await writeFile(storedFilePath, request.file.buffer, { flag: "wx" });
    } catch (error) {
      if (isFileExistsError(error)) {
        throw error;
      }

      try {
        await unlink(storedFilePath);
      } catch (cleanupError) {
        if (!isMissingFileError(cleanupError)) {
          throw new AggregateError(
            [error, cleanupError],
            "The uploaded file could not be saved or cleaned up.",
          );
        }
      }

      throw error;
    }

    try {
      await prisma.$transaction(
        async (transaction) => {
          await transaction.trainingBatch.create({
            data: {
              id: batchId,
              courseId: course.id,
              ruleVersionId: currentRule.id,
              centerId: fields.data.centerId,
              status: "DRAFT",
              sourceFileName,
              sourceFilePath: storedFileName,
            },
          });

          await transaction.candidate.createMany({
            data: assessments.map(({ candidate, qualified, reasons }) => ({
              batchId,
              fullName: candidate.fullName,
              phone: candidate.phone,
              phoneNormalized: normalizePhone(candidate.phone),
              attendance: candidate.attendance,
              marks: candidate.marks,
              practicalMark: candidate.practicalMark ?? null,
              qualified,
              qualificationReasons: reasons,
            })),
          });

          await transaction.auditEvent.create({
            data: {
              aggregate: "TRAINING_BATCH",
              aggregateId: batchId,
              actorId,
              action: "BATCH_IMPORTED",
              details: {
                courseId: course.id,
                ruleVersion: currentRule.version,
                candidateCount: assessments.length,
              },
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      try {
        await unlink(storedFilePath);
      } catch (cleanupError) {
        if (!isMissingFileError(cleanupError)) {
          throw new AggregateError(
            [error, cleanupError],
            "Batch import failed and the uploaded file could not be removed.",
          );
        }
      }

      throw error;
    }

    response.status(201).json({
      batch: {
        id: batchId,
        status: "DRAFT",
        centerId: fields.data.centerId,
        course: { id: course.id, code: course.code, name: course.name },
        ruleVersion: {
          version: currentRule.version,
          minimumAttendance: Number(currentRule.minimumAttendance),
          minimumMarks: currentRule.minimumMarks,
          minimumPracticalMark: currentRule.minimumPracticalMark,
        },
        sourceFileName,
        storedFilePath: `backend/storage/uploads/${storedFileName}`,
      },
      summary: {
        total: assessments.length,
        qualified: assessments.filter((item) => item.qualified).length,
        notQualified: assessments.filter((item) => !item.qualified).length,
      },
      candidates: assessments.map(({ candidate, qualified, reasons }) => ({
        row: candidate.rowNumber,
        fullName: candidate.fullName,
        attendance: candidate.attendance,
        marks: candidate.marks,
        practicalMark: candidate.practicalMark ?? null,
        qualified,
        reasons,
      })),
    });
  });

  router.use(
    (
      error: unknown,
      _request: Request,
      response: Response,
      next: NextFunction,
    ) => {
      if (error instanceof UnsupportedBatchFileError) {
        response.status(415).json({
          error: "UNSUPPORTED_FILE_TYPE",
          message: error.message,
        });
        return;
      }
      if (error instanceof MulterError) {
        const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        response.status(status).json({
          error: error.code,
          message:
            error.code === "LIMIT_FILE_SIZE"
              ? "The CSV file exceeds the 10 MB limit."
              : "Upload exactly one CSV file.",
        });
        return;
      }

      next(error);
    },
  );

  return router;
}
