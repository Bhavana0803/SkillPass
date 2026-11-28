import type {
  ApprovalDecision,
  BatchStatus,
  CandidateCorrectionStatus,
} from "@prisma/client";

export type ApprovalStage = "DISTRICT" | "STATE";

export type ApprovalTransition = {
  stage: ApprovalStage;
  nextStatus: BatchStatus;
};

export function getSubmissionStatus(status: BatchStatus): BatchStatus | null {
  return status === "DRAFT" ? "DISTRICT_REVIEW" : null;
}

export function getApprovalTransition(
  status: BatchStatus,
  requestedStage: ApprovalStage,
  decision: ApprovalDecision,
): ApprovalTransition | null {
  let stage: ApprovalStage;

  if (status === "DISTRICT_REVIEW") {
    stage = "DISTRICT";
  } else if (status === "STATE_REVIEW") {
    stage = "STATE";
  } else {
    return null;
  }

  if (stage !== requestedStage) {
    return null;
  }

  if (decision === "APPROVE") {
    return {
      stage,
      nextStatus: stage === "DISTRICT" ? "STATE_REVIEW" : "APPROVED",
    };
  }

  return {
    stage,
    nextStatus: decision === "REJECT" ? "REJECTED" : "NEEDS_CHANGES",
  };
}

export function getCandidateCorrectionApprovalStatus(
  status: CandidateCorrectionStatus,
  stage: ApprovalStage,
): CandidateCorrectionStatus | null {
  if (stage === "DISTRICT" && status === "DISTRICT_REVIEW") {
    return "STATE_REVIEW";
  }
  if (stage === "STATE" && status === "STATE_REVIEW") {
    return "APPROVED";
  }
  return null;
}
