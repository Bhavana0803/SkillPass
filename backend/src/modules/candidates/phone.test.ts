import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizePhone } from "./phone.js";

test("phone normalization matches digits across common formatting", () => {
  assert.equal(normalizePhone("+1 (555) 234-5678"), "15552345678");
});
