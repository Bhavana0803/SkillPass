import assert from "node:assert/strict";
import { test } from "node:test";
import { candidateRejectionSchema } from "./candidate-rejection.schema.js";

test("candidate rejection requires a review stage and a non-empty reason", () => {
  const valid = candidateRejectionSchema.safeParse({
    stage: "DISTRICT",
    reason: "  Candidate record could not be verified.  ",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.reason, "Candidate record could not be verified.");
  }

  assert.equal(
    candidateRejectionSchema.safeParse({ stage: "STATE", reason: " " }).success,
    false,
  );
});
