import type { CandidateRow } from "./batch.schemas.js";

export type QualificationRules = {
  minimumAttendance: number;
  minimumMarks: number;
  minimumPracticalMark: number | null;
};

export type CandidateAssessment = {
  qualified: boolean;
  reasons: string[];
};

export function assessCandidate(
  candidate: CandidateRow,
  rules: QualificationRules,
): CandidateAssessment {
  const reasons: string[] = [];

  if (candidate.attendance < rules.minimumAttendance) {
    reasons.push(
      `Attendance ${candidate.attendance}% is below ${rules.minimumAttendance}%.`,
    );
  }
  if (candidate.marks < rules.minimumMarks) {
    reasons.push(
      `Marks ${candidate.marks} are below ${rules.minimumMarks}.`,
    );
  }
  if (
    rules.minimumPracticalMark !== null &&
    (candidate.practicalMark === undefined ||
      candidate.practicalMark < rules.minimumPracticalMark)
  ) {
    reasons.push(
      candidate.practicalMark === undefined
        ? "A practical mark is required."
        : `Practical mark ${candidate.practicalMark} is below ${rules.minimumPracticalMark}.`,
    );
  }

  return { qualified: reasons.length === 0, reasons };
}
