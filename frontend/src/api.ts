const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3000";
const apiBase = `${apiUrl}/api/v1`;

export type DemoRole =
  | "STATE_OFFICER"
  | "DISTRICT_OFFICER"
  | "TRAINING_CENTRE";

export type DemoUser = {
  email: string;
  displayName: string;
  role: DemoRole;
};

export type DemoSession = {
  accessToken: string;
  expiresAt: string;
  user: DemoUser;
};

const sessionStorageKey = "skillpass.demo.accessToken";

export type CourseRule = {
  id: string;
  version: number;
  minimumAttendance: number;
  minimumMarks: number;
  minimumPracticalMark: number | null;
  effectiveAt: string;
};

export type Course = {
  id: string;
  code: string;
  name: string;
  currentRule: CourseRule | null;
};

export type BatchImportResult = {
  batch: {
    id: string;
    status: string;
    centerId: string;
    course: Pick<Course, "id" | "code" | "name">;
    ruleVersion: Omit<CourseRule, "id" | "effectiveAt">;
    sourceFileName: string;
    storedFilePath: string;
  };
  summary: {
    total: number;
    qualified: number;
    notQualified: number;
  };
  candidates: Array<{
    row: number;
    fullName: string;
    attendance: number;
    marks: number;
    practicalMark: number | null;
    qualified: boolean;
    reasons: string[];
  }>;
};

export type BatchRowError = {
  row: number;
  field: string;
  message: string;
};

export type BatchStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "DISTRICT_REVIEW"
  | "STATE_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "NEEDS_CHANGES";

export type BatchSummary = {
  id: string;
  status: BatchStatus;
  centerId: string;
  createdAt: string;
  updatedAt: string;
  course: Pick<Course, "id" | "code" | "name">;
  ruleVersion: { version: number };
  candidateCount: number;
  approvalCount: number;
};

export type BatchDecision = "APPROVE" | "REJECT" | "REQUEST_CHANGES";

export type BatchApproval = {
  id: string;
  batchId: string;
  actorId: string;
  stage: "DISTRICT" | "STATE";
  decision: BatchDecision;
  reason: string | null;
  createdAt: string;
};

export type CandidateCorrectionStatus =
  | "NOT_REQUIRED"
  | "REJECTED"
  | "DISTRICT_REVIEW"
  | "STATE_REVIEW"
  | "APPROVED";

export type CandidateCorrectionInput = {
  fullName: string;
  phone: string;
  attendance: number;
  marks: number;
  practicalMark?: number;
};

export type CandidateCorrection = {
  batch: {
    id: string;
    centerId: string;
    course: Pick<Course, "code" | "name">;
    ruleVersion: {
      minimumAttendance: number;
      minimumMarks: number;
      minimumPracticalMark: number | null;
    };
  };
  candidate: {
    id: string;
    fullName: string;
    phone: string;
    attendance: number;
    marks: number;
    practicalMark: number | null;
    qualified: boolean;
    qualificationReasons: string[];
  };
  rejection: {
    stage: "DISTRICT" | "STATE";
    reason: string;
    createdAt: string;
  };
};

export type BatchDetail = {
  id: string;
  status: BatchStatus;
  centerId: string;
  sourceFileName: string | null;
  createdAt: string;
  updatedAt: string;
  course: Pick<Course, "id" | "code" | "name">;
  ruleVersion: {
    version: number;
    minimumAttendance: number;
    minimumMarks: number;
    minimumPracticalMark: number | null;
  };
  candidates: Array<{
    id: string;
    fullName: string;
    phone: string;
    attendance: number;
    marks: number;
    practicalMark: number | null;
    qualified: boolean;
    qualificationReasons: string[];
    correctionStatus: CandidateCorrectionStatus;
    rejection: {
      id: string;
      actorId: string;
      stage: string;
      reason: string;
      createdAt: string;
    } | null;
  }>;
  approvals: BatchApproval[];
};

type ApiError = {
  error?: string;
  message?: string;
  errors?: BatchRowError[];
  details?: Array<{ field: string; message: string }>;
};

export class ApiRequestError extends Error {
  readonly code: string;
  readonly rowErrors: BatchRowError[];

  constructor(message: string, code: string, rowErrors: BatchRowError[] = []) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.rowErrors = rowErrors;
  }
}

async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    const headers = new Headers(options?.headers);
    const accessToken = sessionStorage.getItem(sessionStorageKey);
    if (accessToken) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }
    response = await fetch(`${apiBase}${path}`, {
      ...(options ?? {}),
      headers,
    });
  } catch {
    throw new ApiRequestError(
      `Could not connect to the API at ${apiUrl}. Check that the backend is running.`,
      "NETWORK_ERROR",
    );
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const apiError = body as ApiError | null;
    const details = apiError?.details
      ?.map((item) => `${item.field}: ${item.message}`)
      .join(" ");
    throw new ApiRequestError(
      apiError?.message ??
        (details || undefined) ??
        apiError?.error ??
        `Request failed with status ${response.status}.`,
      apiError?.error ?? "REQUEST_FAILED",
      apiError?.errors ?? [],
    );
  }

  return body as T;
}

export async function loginDemo(
  email: string,
  password: string,
): Promise<DemoSession> {
  const session = await request<DemoSession>("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  sessionStorage.setItem(sessionStorageKey, session.accessToken);
  return session;
}

export async function getCurrentDemoUser(): Promise<DemoUser> {
  const result = await request<{ user: DemoUser }>("/auth/me");
  return result.user;
}

export function clearDemoSession(): void {
  sessionStorage.removeItem(sessionStorageKey);
}

export function hasDemoSession(): boolean {
  return sessionStorage.getItem(sessionStorageKey) !== null;
}

export async function logoutDemo(): Promise<void> {
  try {
    await request<{ loggedOut: boolean }>("/auth/logout", { method: "POST" });
  } finally {
    clearDemoSession();
  }
}

export function listCourses(): Promise<Course[]> {
  return request<Course[]>("/courses");
}

export function createCourse(input: {
  name: string;
  code: string;
  rule: {
    minimumAttendance: number;
    minimumMarks: number;
    minimumPracticalMark: number | null;
  };
}): Promise<Course> {
  return request<Course>("/courses", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function createRuleVersion(
  courseId: string,
  input: {
    minimumAttendance: number;
    minimumMarks: number;
    minimumPracticalMark: number | null;
  },
): Promise<CourseRule> {
  return request<CourseRule>(`/courses/${encodeURIComponent(courseId)}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function importBatch(input: {
  courseId: string;
  centerId: string;
  file: File;
}): Promise<BatchImportResult> {
  const formData = new FormData();
  formData.set("courseId", input.courseId);
  formData.set("centerId", input.centerId);
  formData.set("file", input.file);
  return request<BatchImportResult>("/batches/import", {
    method: "POST",
    body: formData,
  });
}

export function listBatches(): Promise<BatchSummary[]> {
  return request<BatchSummary[]>("/batches");
}

export function listCandidateCorrections(): Promise<CandidateCorrection[]> {
  return request<CandidateCorrection[]>("/batches/corrections");
}

export function getBatch(batchId: string): Promise<BatchDetail> {
  return request<BatchDetail>(`/batches/${encodeURIComponent(batchId)}`);
}

export function submitBatch(
  batchId: string,
): Promise<{ status: BatchStatus }> {
  return request<{ status: BatchStatus }>(
    `/batches/${encodeURIComponent(batchId)}/submit`,
    { method: "POST" },
  );
}

export function decideBatch(
  batchId: string,
  input: {
    stage: "DISTRICT" | "STATE";
    decision: BatchDecision;
    reason?: string;
  },
): Promise<{ status: BatchStatus; approval: BatchApproval }> {
  return request<{ status: BatchStatus; approval: BatchApproval }>(
    `/batches/${encodeURIComponent(batchId)}/decisions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export type CandidateCertificate = {
  candidateName: string;
  certificateNo: string;
  issuedAt: string;
  course: { code: string; name: string };
};

export type VerifiedCertificate = {
  certificateNo: string;
  status: "VALID" | "NOT_VALID";
  candidateName: string;
  course: { code: string; name: string };
  issuedAt: string;
};

export function lookupCertificates(phone: string): Promise<{
  certificates: CandidateCertificate[];
}> {
  return request<{ certificates: CandidateCertificate[] }>(
    `/certificates/lookup?phone=${encodeURIComponent(phone)}`,
  );
}

export function verifyCertificate(
  certificateNo: string,
): Promise<VerifiedCertificate> {
  return request<VerifiedCertificate>(
    `/certificates/${encodeURIComponent(certificateNo)}`,
  );
}

export function rejectCandidate(
  batchId: string,
  candidateId: string,
  input: { stage: "DISTRICT" | "STATE"; reason: string },
): Promise<{
  rejection: {
    id: string;
    actorId: string;
    stage: string;
    reason: string;
    createdAt: string;
  };
}> {
  return request(
    `/batches/${encodeURIComponent(batchId)}/candidates/${encodeURIComponent(candidateId)}/rejection`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export function submitCandidateCorrection(
  batchId: string,
  candidateId: string,
  input: CandidateCorrectionInput,
): Promise<{
  correctionStatus: CandidateCorrectionStatus;
  qualified: boolean;
  qualificationReasons: string[];
}> {
  return request(
    `/batches/${encodeURIComponent(batchId)}/candidates/${encodeURIComponent(candidateId)}/correction`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export function approveCandidateCorrection(
  batchId: string,
  candidateId: string,
  stage: "DISTRICT" | "STATE",
): Promise<{
  correctionStatus: CandidateCorrectionStatus;
  certificateNo: string | null;
}> {
  return request(
    `/batches/${encodeURIComponent(batchId)}/candidates/${encodeURIComponent(candidateId)}/correction-approval`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage }),
    },
  );
}
