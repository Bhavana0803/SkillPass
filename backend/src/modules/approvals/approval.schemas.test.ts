import assert from "node:assert/strict";
import { test } from "node:test";
import { batchDecisionSchema } from "./approval.schemas.js";

test("reviewers must provide a reason when rejecting or requesting changes", () => {
  const rejectWithoutReason = batchDecisionSchema.safeParse({
    stage: "DISTRICT",
    decision: "REJECT",
  });
  const changeRequestWithoutReason = batchDecisionSchema.safeParse({
    stage: "DISTRICT",
    decision: "REQUEST_CHANGES",
  });

  assert.equal(rejectWithoutReason.success, false);
  assert.equal(changeRequestWithoutReason.success, false);
});

test("an approval can be recorded without a reason", () => {
  const approval = batchDecisionSchema.safeParse({
    stage: "STATE",
    decision: "APPROVE",
  });

  assert.equal(approval.success, true);
});
