import { parse } from "csv-parse/sync";
import { normalizePhone } from "../candidates/phone.js";
import { candidateRowSchema, type CandidateRow } from "./batch.schemas.js";

export type BatchRowError = {
  row: number;
  field: string;
  message: string;
};

export type ParsedCandidate = CandidateRow & {
  rowNumber: number;
};

export type CsvParseResult = {
  candidates: ParsedCandidate[];
  errors: BatchRowError[];
};

const requiredHeaders = ["fullName", "phone", "attendance", "marks"];
const allowedHeaders = [...requiredHeaders, "practicalMark"];

function invalidFile(message: string): CsvParseResult {
  return {
    candidates: [],
    errors: [{ row: 1, field: "file", message }],
  };
}

function numericValue(value: string | undefined): number {
  if (value === undefined || value.trim() === "") {
    return Number.NaN;
  }

  return Number(value);
}

export function parseBatchCsv(file: Buffer): CsvParseResult {
  let records: string[][];
  try {
    records = parse(file, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Malformed CSV.";
    return invalidFile(`CSV could not be parsed: ${message}`);
  }

  if (records.length === 0) {
    return invalidFile("The file is empty.");
  }

  const headers = records[0].map((header) => header.trim());
  const duplicateHeaders = headers.filter(
    (header, index) => headers.indexOf(header) !== index,
  );
  const missingHeaders = requiredHeaders.filter(
    (header) => !headers.includes(header),
  );
  const unexpectedHeaders = headers.filter(
    (header) => !allowedHeaders.includes(header),
  );
  const headerErrors: BatchRowError[] = [];

  if (duplicateHeaders.length > 0) {
    headerErrors.push({
      row: 1,
      field: "header",
      message: `Duplicate column: ${duplicateHeaders[0]}.`,
    });
  }
  if (missingHeaders.length > 0) {
    headerErrors.push({
      row: 1,
      field: "header",
      message: `Missing required column: ${missingHeaders[0]}.`,
    });
  }
  if (unexpectedHeaders.length > 0) {
    headerErrors.push({
      row: 1,
      field: "header",
      message: `Unexpected column: ${unexpectedHeaders[0]}.`,
    });
  }
  if (headerErrors.length > 0) {
    return { candidates: [], errors: headerErrors };
  }

  if (records.length === 1) {
    return invalidFile("Add at least one candidate row below the header.");
  }

  const candidates: ParsedCandidate[] = [];
  const errors: BatchRowError[] = [];
  const seenCandidates = new Map<string, number>();

  records.slice(1).forEach((values, index) => {
    const rowNumber = index + 2;
    const cells = new Map(headers.map((header, cell) => [header, values[cell]]));
    const practicalMark = cells.get("practicalMark");
    const rawCandidate = {
      fullName: cells.get("fullName") ?? "",
      phone: cells.get("phone") ?? "",
      attendance: numericValue(cells.get("attendance")),
      marks: numericValue(cells.get("marks")),
      ...(practicalMark === undefined || practicalMark.trim() === ""
        ? {}
        : { practicalMark: numericValue(practicalMark) }),
    };
    const candidate = candidateRowSchema.safeParse(rawCandidate);

    if (!candidate.success) {
      for (const issue of candidate.error.issues) {
        errors.push({
          row: rowNumber,
          field: issue.path.map(String).join(".") || "row",
          message: issue.message,
        });
      }
      return;
    }

    const normalizedName = candidate.data.fullName
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
    const identity = JSON.stringify([
      normalizedName,
      normalizePhone(candidate.data.phone),
    ]);
    const firstOccurrenceRow = seenCandidates.get(identity);
    if (firstOccurrenceRow !== undefined) {
      errors.push({
        row: rowNumber,
        field: "candidate",
        message: `Duplicate candidate details also appear on row ${firstOccurrenceRow}.`,
      });
      return;
    }

    seenCandidates.set(identity, rowNumber);
    candidates.push({ ...candidate.data, rowNumber });
  });

  return { candidates, errors };
}
