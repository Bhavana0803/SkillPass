import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getApprovalTransition,
  getCandidateCorrectionApprovalStatus,
  getSubmissionStatus,
} from "./approval.transitions.js";

test("only draft batches can be submitted into district review", () => {
  assert.equal(getSubmissionStatus("DRAFT"), "DISTRICT_REVIEW");
  assert.equal(getSubmissionStatus("APPROVED"), null);
});

test("district approval advances a batch to state review", () => {
  assert.deepEqual(getApprovalTransition("DISTRICT_REVIEW", "DISTRICT", "APPROVE"), {
    stage: "DISTRICT",
    nextStatus: "STATE_REVIEW",
  });
});

test("state approval completes the batch approval workflow", () => {
  assert.deepEqual(getApprovalTransition("STATE_REVIEW", "STATE", "APPROVE"), {
    stage: "STATE",
    nextStatus: "APPROVED",
  });
});

test("rejection and change requests stop the approval chain", () => {
  assert.equal(
    getApprovalTransition("DISTRICT_REVIEW", "DISTRICT", "REJECT")?.nextStatus,
    "REJECTED",
  );
  assert.equal(
    getApprovalTransition("STATE_REVIEW", "STATE", "REQUEST_CHANGES")?.nextStatus,
    "NEEDS_CHANGES",
  );
  assert.equal(getApprovalTransition("DRAFT", "DISTRICT", "APPROVE"), null);
  assert.equal(
    getApprovalTransition("STATE_REVIEW", "DISTRICT", "APPROVE"),
    null,
  );
});

test("corrected candidates return from District to State review", () => {
  assert.equal(
    getCandidateCorrectionApprovalStatus("DISTRICT_REVIEW", "DISTRICT"),
    "STATE_REVIEW",
  );
  assert.equal(
    getCandidateCorrectionApprovalStatus("STATE_REVIEW", "STATE"),
    "APPROVED",
  );
  assert.equal(
    getCandidateCorrectionApprovalStatus("DISTRICT_REVIEW", "STATE"),
    null,
  );
});
