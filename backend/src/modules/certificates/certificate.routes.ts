import { Router } from "express";
import type { PrismaClient } from "@prisma/client";
import { normalizePhone } from "../candidates/phone.js";

function isValidPhone(phone: string): boolean {
  return /^\d{7,20}$/.test(phone);
}

export function createCertificateRouter(prisma: PrismaClient) {
  const router = Router();

  router.get("/lookup", async (request, response) => {
    const rawPhone =
      typeof request.query.phone === "string" ? request.query.phone : "";
    const phone = normalizePhone(rawPhone);
    if (!isValidPhone(phone)) {
      response.status(400).json({
        error: "INVALID_PHONE",
        message: "Enter a phone number containing 7 to 20 digits.",
      });
      return;
    }

    const candidates = await prisma.candidate.findMany({
      where: {
        phoneNormalized: phone,
        qualified: true,
        correctionStatus: { in: ["NOT_REQUIRED", "APPROVED"] },
        rejections: { none: { resolvedAt: null } },
        batch: { status: "APPROVED" },
        certificates: { some: { status: "VALID" } },
      },
      orderBy: { fullName: "asc" },
      select: {
        fullName: true,
        certificates: {
          where: { status: "VALID" },
          orderBy: { issuedAt: "desc" },
          select: {
            certificateNo: true,
            issuedAt: true,
            course: { select: { code: true, name: true } },
          },
        },
      },
    });

    response.json({
      certificates: candidates.flatMap((candidate) =>
        candidate.certificates.map((certificate) => ({
          candidateName: candidate.fullName,
          certificateNo: certificate.certificateNo,
          issuedAt: certificate.issuedAt,
          course: certificate.course,
        })),
      ),
    });
  });

  router.get("/:certificateNo", async (request, response) => {
    const certificateNo =
      typeof request.params.certificateNo === "string"
        ? request.params.certificateNo.trim()
        : "";
    if (!certificateNo) {
      response.status(400).json({ error: "INVALID_CERTIFICATE_NUMBER" });
      return;
    }

    const certificate = await prisma.certificate.findUnique({
      where: { certificateNo },
      select: {
        certificateNo: true,
        status: true,
        issuedAt: true,
        course: { select: { code: true, name: true } },
        candidate: {
          select: {
            fullName: true,
            qualified: true,
            correctionStatus: true,
            rejections: {
              where: { resolvedAt: null },
              select: { id: true },
            },
            batch: { select: { status: true } },
          },
        },
      },
    });
    if (!certificate) {
      response.status(404).json({
        error: "CERTIFICATE_NOT_FOUND",
        message: "No certificate matches this verification code.",
      });
      return;
    }

    const valid =
      certificate.status === "VALID" &&
      certificate.candidate.qualified &&
      ["NOT_REQUIRED", "APPROVED"].includes(
        certificate.candidate.correctionStatus,
      ) &&
      certificate.candidate.rejections.length === 0 &&
      certificate.candidate.batch.status === "APPROVED";
    response.json({
      certificateNo: certificate.certificateNo,
      status: valid ? "VALID" : "NOT_VALID",
      candidateName: certificate.candidate.fullName,
      course: certificate.course,
      issuedAt: certificate.issuedAt,
    });
  });

  return router;
}
