import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBatchCsv } from "./csv.js";
import { assessCandidate } from "./qualification.js";

test("parses valid candidate rows while retaining spreadsheet row numbers", () => {
  const result = parseBatchCsv(
    Buffer.from(
      "fullName,phone,attendance,marks,practicalMark\nAsha Rao,+919876543210,90,80,75\n",
    ),
  );

  assert.deepEqual(result.errors, []);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].rowNumber, 2);
  assert.equal(result.candidates[0].fullName, "Asha Rao");
  assert.equal(result.candidates[0].attendance, 90);
});

test("rejects all rows with invalid values and reports source row numbers", () => {
  const result = parseBatchCsv(
    Buffer.from("fullName,phone,attendance,marks\nAsha,123,110,80\n"),
  );

  assert.equal(result.candidates.length, 0);
  assert.ok(result.errors.length >= 2);
  assert.ok(result.errors.every((error) => error.row === 2));
});

test("rejects duplicate name and phone pairs within the same CSV", () => {
  const result = parseBatchCsv(
    Buffer.from(
      "fullName,phone,attendance,marks\nAsha Rao,+91 98765 43210,90,80\n asha   rao,919876543210,88,79\n",
    ),
  );

  assert.equal(result.candidates.length, 1);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].row, 3);
  assert.equal(result.errors[0].field, "candidate");
  assert.match(result.errors[0].message, /row 2/);
});

test("allows a shared name or phone when the name and phone pair differs", () => {
  const result = parseBatchCsv(
    Buffer.from(
      "fullName,phone,attendance,marks\nAsha Rao,12345678,90,80\nAsha Rao,87654321,90,80\nMeera Rao,12345678,90,80\n",
    ),
  );

  assert.equal(result.candidates.length, 3);
  assert.deepEqual(result.errors, []);
});

test("rejects malformed or incomplete CSV headers", () => {
  const result = parseBatchCsv(Buffer.from("fullName,phone\nAsha,12345678\n"));

  assert.equal(result.candidates.length, 0);
  assert.equal(result.errors[0].row, 1);
  assert.match(result.errors[0].message, /Missing required column/);
});

test("rejects attendance precision that the database cannot preserve", () => {
  const result = parseBatchCsv(
    Buffer.from("fullName,phone,attendance,marks\nAsha,12345678,79.999,80\n"),
  );

  assert.equal(result.candidates.length, 0);
  assert.ok(result.errors.some((error) => error.field === "attendance"));
});

test("assesses eligibility against the supplied course rule", () => {
  const assessment = assessCandidate(
    {
      fullName: "Asha Rao",
      phone: "+919876543210",
      attendance: 70,
      marks: 40,
      practicalMark: 20,
    },
    {
      minimumAttendance: 80,
      minimumMarks: 50,
      minimumPracticalMark: 30,
    },
  );

  assert.equal(assessment.qualified, false);
  assert.equal(assessment.reasons.length, 3);
});
