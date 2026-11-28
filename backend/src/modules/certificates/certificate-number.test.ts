import assert from "node:assert/strict";
import { test } from "node:test";
import { createCertificateNumber } from "./certificate-number.js";

test("certificate numbers contain the year and a unique opaque suffix", () => {
  const first = createCertificateNumber(2026);
  const second = createCertificateNumber(2026);

  assert.match(first, /^SP-2026-[A-F0-9]{12}$/);
  assert.notEqual(first, second);
});