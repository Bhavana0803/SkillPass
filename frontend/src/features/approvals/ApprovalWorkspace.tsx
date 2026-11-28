import { useEffect, useState } from "react";
import {
  ApiRequestError,
  approveCandidateCorrection,
  decideBatch,
  getBatch,
  listBatches,
  rejectCandidate,
  type BatchDecision,
  type BatchDetail,
  type BatchStatus,
  type BatchSummary,
  type DemoRole,
} from "../../api";
import { SuccessToast } from "../../components/SuccessToast";

const panelClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6";
const inputClass =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-4 focus:ring-teal-700/10";
const statusClass: Record<BatchStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  SUBMITTED: "bg-blue-50 text-blue-800",
  DISTRICT_REVIEW: "bg-amber-50 text-amber-900",
  STATE_REVIEW: "bg-violet-50 text-violet-800",
  APPROVED: "bg-teal-50 text-teal-800",
  REJECTED: "bg-red-50 text-red-800",
  NEEDS_CHANGES: "bg-orange-50 text-orange-900",
};

const primaryActionClass =
  "rounded-lg bg-teal-700 px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const neutralActionClass =
  "rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";
const dangerActionClass =
  "rounded-lg border border-red-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-red-800 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50";

export function ApprovalWorkspace({
  role,
}: {
  role: Extract<DemoRole, "STATE_OFFICER" | "DISTRICT_OFFICER">;
}) {
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [detail, setDetail] = useState<BatchDetail | null>(null);
  const [reason, setReason] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isLoadingQueue, setIsLoadingQueue] = useState(true);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [rejectingCandidateId, setRejectingCandidateId] = useState("");
  const [approvingCandidateId, setApprovingCandidateId] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const pendingReviewCount = batches.filter((batch) =>
    role === "STATE_OFFICER"
      ? batch.status === "STATE_REVIEW"
      : batch.status === "DISTRICT_REVIEW",
  ).length;

  useEffect(() => {
    let active = true;
    setIsLoadingQueue(true);
    const reviewStatus =
      role === "STATE_OFFICER" ? "STATE_REVIEW" : "DISTRICT_REVIEW";
    listBatches()
      .then((loadedBatches) => {
        if (active) {
          const orderedBatches = [...loadedBatches].sort(
            (left, right) =>
              Number(right.status === reviewStatus) -
              Number(left.status === reviewStatus),
          );
          setBatches(orderedBatches);
          setSelectedBatchId((current) =>
            orderedBatches.some((batch) => batch.id === current)
              ? current
              : orderedBatches.find((batch) => batch.status === reviewStatus)
                    ?.id ??
                  orderedBatches[0]?.id ??
                  "",
          );
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : "Could not load batches.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingQueue(false);
        }
      });

    return () => {
      active = false;
    };
  }, [reloadKey, role]);

  useEffect(() => {
    if (!selectedBatchId) {
      setDetail(null);
      return;
    }

    let active = true;
    setDetail(null);
    setIsLoadingDetail(true);
    getBatch(selectedBatchId)
      .then((loadedDetail) => {
        if (active) {
          setDetail(loadedDetail);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setDetail(null);
          setErrorMessage(
            error instanceof Error ? error.message : "Could not load this batch.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingDetail(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedBatchId, reloadKey]);

  async function handleDecision(decision: BatchDecision) {
    if (!detail) {
      return;
    }

    if (decision !== "APPROVE" && !reason.trim()) {
      setErrorMessage("Add a reason when rejecting or requesting changes.");
      return;
    }

    setIsSaving(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      await decideBatch(detail.id, {
        stage: detail.status === "DISTRICT_REVIEW" ? "DISTRICT" : "STATE",
        decision,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
      setReason("");
      const stageName =
        detail.status === "DISTRICT_REVIEW" ? "District" : "State";
      if (decision === "APPROVE") {
        setSuccessMessage(
          stageName === "District"
            ? "Batch approved at District review and sent to State review."
            : "Batch approved at State review. Eligible certificates have been issued.",
        );
      } else if (decision === "REJECT") {
        setSuccessMessage(`Batch rejected at ${stageName} review.`);
      } else {
        setSuccessMessage(`Changes requested at ${stageName} review.`);
      }
      setReloadKey((current) => current + 1);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError || error instanceof Error
          ? error.message
          : "Could not save the review decision.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCandidateRejection(
    candidateId: string,
    stage: "DISTRICT" | "STATE",
    rejectionReason: string,
  ) {
    if (!detail) {
      return;
    }

    setRejectingCandidateId(candidateId);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      await rejectCandidate(detail.id, candidateId, {
        stage,
        reason: rejectionReason,
      });
      setSuccessMessage(
        `Candidate rejected at ${stage.toLowerCase()} review and returned to the Training Centre for correction.`,
      );
      setReloadKey((current) => current + 1);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not reject this candidate.",
      );
    } finally {
      setRejectingCandidateId("");
    }
  }

  async function handleCorrectionApproval(
    candidateId: string,
    stage: "DISTRICT" | "STATE",
  ) {
    if (!detail) {
      return;
    }

    setApprovingCandidateId(candidateId);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const result = await approveCandidateCorrection(
        detail.id,
        candidateId,
        stage,
      );
      setSuccessMessage(
        result.certificateNo
          ? "Corrected candidate approved at State review. A certificate has been issued."
          : stage === "DISTRICT"
            ? "Corrected candidate approved at District review and sent to State review."
            : "Corrected candidate approved at State review.",
      );
      setReloadKey((current) => current + 1);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not approve the corrected candidate.",
      );
    } finally {
      setApprovingCandidateId("");
    }
  }

  return (
    <div className="space-y-6">
      <SuccessToast message={successMessage} setMessage={setSuccessMessage} />
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
          Batch review and approvals
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          Submit draft batches to district review, then record district and state
          decisions. Each decision is kept in the batch history.
        </p>
      </section>

      {errorMessage && (
        <div
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          role="alert"
        >
          <strong>Action could not be completed</strong>
          <p className="mb-0 mt-1">{errorMessage}</p>
        </div>
      )}

      {!isLoadingQueue && batches.length > 0 && pendingReviewCount === 0 && (
        <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950">
          No batches are currently awaiting{" "}
          {role === "STATE_OFFICER" ? "State" : "District"} review. The queue
          still includes all batches and their history.
        </p>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(260px,0.8fr)_minmax(0,2fr)]">
        <section className={panelClass} aria-labelledby="queue-title">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h3 id="queue-title" className="text-lg font-semibold">
                Review queue
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {pendingReviewCount} awaiting your review · {batches.length} total
              </p>
            </div>
            <button
              className={neutralActionClass}
              disabled={isLoadingQueue}
              onClick={() => setReloadKey((current) => current + 1)}
              type="button"
            >
              Refresh
            </button>
          </div>

          {isLoadingQueue && batches.length === 0 ? (
            <p className="py-6 text-sm text-slate-500">Loading batches…</p>
          ) : batches.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center">
              <p className="font-medium text-slate-800">No batches yet</p>
              <p className="mb-0 mt-1 text-sm leading-5 text-slate-500">
                Training centres create draft batches by uploading candidate CSVs.
              </p>
            </div>
          ) : (
            <ul className="grid gap-2">
              {batches.map((batch) => (
                <li key={batch.id}>
                  <button
                    aria-current={selectedBatchId === batch.id ? "true" : undefined}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      selectedBatchId === batch.id
                        ? "border-teal-300 bg-teal-50/60 ring-2 ring-teal-700/10"
                        : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                    onClick={() => {
                      setErrorMessage("");
                      setDetail(null);
                      setReason("");
                      setSelectedBatchId(batch.id);
                    }}
                    type="button"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">
                          {batch.course.code} · {batch.course.name}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          Centre {batch.centerId}
                        </span>
                      </span>
                      <StatusBadge status={batch.status} />
                    </span>
                    <span className="mt-3 flex justify-between text-xs text-slate-500">
                      <span>{batch.candidateCount} candidates</span>
                      <span>{batch.approvalCount} decisions</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Selected batch details">
          {isLoadingDetail && !detail ? (
            <div className={`${panelClass} py-12 text-center text-sm text-slate-500`}>
              Loading batch details…
            </div>
          ) : detail ? (
            <BatchReview
              detail={detail}
              approvingCandidateId={approvingCandidateId}
              isSaving={isSaving}
              onCandidateRejection={handleCandidateRejection}
              onCorrectionApproval={handleCorrectionApproval}
              onDecision={handleDecision}
              onReasonChange={setReason}
              rejectingCandidateId={rejectingCandidateId}
              reason={reason}
              role={role}
            />
          ) : (
            <div className={`${panelClass} py-12 text-center text-sm text-slate-500`}>
              Select a batch to see its candidate list and review history.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function BatchReview({
  detail,
  approvingCandidateId,
  isSaving,
  onCandidateRejection,
  onCorrectionApproval,
  onDecision,
  onReasonChange,
  rejectingCandidateId,
  reason,
  role,
}: {
  detail: BatchDetail;
  approvingCandidateId: string;
  isSaving: boolean;
  onCandidateRejection: (
    candidateId: string,
    stage: "DISTRICT" | "STATE",
    reason: string,
  ) => Promise<void>;
  onCorrectionApproval: (
    candidateId: string,
    stage: "DISTRICT" | "STATE",
  ) => Promise<void>;
  onDecision: (decision: BatchDecision) => void;
  onReasonChange: (reason: string) => void;
  rejectingCandidateId: string;
  reason: string;
  role: Extract<DemoRole, "STATE_OFFICER" | "DISTRICT_OFFICER">;
}) {
  const [candidateReasons, setCandidateReasons] = useState<Record<string, string>>(
    {},
  );
  const decisionPending =
    detail.status === "DISTRICT_REVIEW" || detail.status === "STATE_REVIEW";
  const stage = detail.status === "DISTRICT_REVIEW" ? "District" : "State";
  const expectedRole =
    detail.status === "DISTRICT_REVIEW" ? "DISTRICT_OFFICER" : "STATE_OFFICER";
  const canDecide = decisionPending && role === expectedRole;
  const hasCandidateActions =
    canDecide ||
    detail.candidates.some(
      (candidate) => candidate.correctionStatus !== "NOT_REQUIRED",
    );

  return (
    <div className="space-y-5">
      <section className={panelClass}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-1 text-xs font-bold tracking-[0.14em] text-teal-800">
              {detail.course.code} · RULE VERSION {detail.ruleVersion.version}
            </p>
            <h3 className="text-xl font-semibold text-slate-950">
              {detail.course.name}
            </h3>
            <p className="mb-0 mt-1 text-sm text-slate-600">
              Training centre {detail.centerId}
              {detail.sourceFileName && ` · ${detail.sourceFileName}`}
            </p>
          </div>
          <StatusBadge status={detail.status} />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <InfoCard label="Candidates" value={detail.candidates.length} />
          <InfoCard
            label="Qualified"
            value={detail.candidates.filter((candidate) => candidate.qualified).length}
          />
          <InfoCard
            label="Not qualified"
            value={detail.candidates.filter((candidate) => !candidate.qualified).length}
          />
          <InfoCard label="Approvals" value={detail.approvals.length} />
        </div>

        <p className="mb-0 mt-4 text-xs leading-5 text-slate-500">
          Rule: attendance ≥ {detail.ruleVersion.minimumAttendance}% · marks ≥{" "}
          {detail.ruleVersion.minimumMarks}
          {detail.ruleVersion.minimumPracticalMark !== null &&
            ` · practical ≥ ${detail.ruleVersion.minimumPracticalMark}`}
        </p>
      </section>

      {detail.status === "DRAFT" && (
        <section className={panelClass}>
          <p className="mb-0 text-sm leading-6 text-slate-600">
            This draft is waiting for its training centre to submit it for review.
          </p>
        </section>
      )}

      {decisionPending && !canDecide && (
        <section className={panelClass}>
          <h4 className="font-semibold text-slate-900">
            Awaiting {stage.toLowerCase()} officer
          </h4>
          <p className="mb-0 mt-1 text-sm leading-6 text-slate-600">
            Sign in as a {expectedRole.replace("_", " ").toLowerCase()} to record
            this decision.
          </p>
        </section>
      )}

      {canDecide && (
        <section className={panelClass}>
          <h4 className="font-semibold text-slate-900">{stage} review decision</h4>
          <p className="mb-4 mt-1 text-sm leading-6 text-slate-600">
            Review the batch and record your decision. The signed-in demo user is
            recorded in the approval history.
          </p>
          <div className="grid gap-4">
            <label className="grid gap-2 text-sm font-medium text-slate-700">
              Reason (required for rejection or changes)
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                maxLength={1000}
                value={reason}
                onChange={(event) => onReasonChange(event.target.value)}
                placeholder="Add review notes if needed"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                className={primaryActionClass}
                disabled={isSaving}
                onClick={() => onDecision("APPROVE")}
                type="button"
              >
                {isSaving
                  ? "Saving…"
                  : stage === "District"
                    ? "Approve to state"
                    : "Approve batch"}
              </button>
              <button
                className={neutralActionClass}
                disabled={isSaving || !reason.trim()}
                onClick={() => onDecision("REQUEST_CHANGES")}
                type="button"
              >
                Request changes
              </button>
              <button
                className={dangerActionClass}
                disabled={isSaving || !reason.trim()}
                onClick={() => onDecision("REJECT")}
                type="button"
              >
                Reject
              </button>
            </div>
          </div>
        </section>
      )}

      {detail.status === "NEEDS_CHANGES" && (
        <section className="rounded-2xl border border-orange-200 bg-orange-50 p-5 text-sm leading-6 text-orange-950">
          <strong>Changes requested</strong>
          <p className="mb-0 mt-1">
            The decision and its reason are recorded below. Whole-batch corrections
            are not available here; individually rejected candidates can be
            corrected by the Training Centre.
          </p>
        </section>
      )}

      {detail.status === "REJECTED" && (
        <section className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm leading-6 text-red-950">
          This batch was rejected. See the approval history for the reason.
        </section>
      )}

      {detail.status === "APPROVED" && (
        <section className="rounded-2xl border border-teal-200 bg-teal-50 p-5 text-sm leading-6 text-teal-950">
          <strong>Batch approved.</strong> Certificates have been issued to
          qualified candidates who were not individually rejected.
        </section>
      )}

      <section className={panelClass} aria-labelledby="candidates-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h4 id="candidates-title" className="font-semibold text-slate-950">
              Candidate qualification
            </h4>
            <p className="mb-0 mt-1 text-xs text-slate-500">
              Results use the rule version stored on this batch.
            </p>
          </div>
          <span className="text-xs text-slate-500">
            {detail.candidates.length} records
          </span>
        </div>
        <div className="overflow-x-auto">
          <table
            className={`w-full ${hasCandidateActions ? "min-w-[960px]" : "min-w-[700px]"} border-collapse text-left text-sm`}
          >
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-3 font-semibold">Candidate</th>
                <th className="px-3 py-3 font-semibold">Attendance</th>
                <th className="px-3 py-3 font-semibold">Marks</th>
                <th className="px-3 py-3 font-semibold">Qualification</th>
                <th className="px-3 py-3 font-semibold">Reason</th>
                {hasCandidateActions && (
                  <th className="px-3 py-3 font-semibold">Candidate decision</th>
                )}
              </tr>
            </thead>
            <tbody>
              {detail.candidates.map((candidate) => {
                const correctionStage =
                  candidate.correctionStatus === "DISTRICT_REVIEW"
                    ? "DISTRICT"
                    : candidate.correctionStatus === "STATE_REVIEW"
                      ? "STATE"
                      : null;
                const correctionRole =
                  correctionStage === "DISTRICT"
                    ? "DISTRICT_OFFICER"
                    : correctionStage === "STATE"
                      ? "STATE_OFFICER"
                      : null;
                const canReviewCorrection =
                  correctionStage !== null && role === correctionRole;

                return (
                  <tr
                    className="border-b border-slate-100 last:border-0"
                    key={candidate.id}
                  >
                    <td className="px-3 py-3">
                      <span className="block font-medium text-slate-900">
                        {candidate.fullName}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {candidate.phone}
                      </span>
                    </td>
                    <td className="px-3 py-3">{candidate.attendance}%</td>
                    <td className="px-3 py-3">{candidate.marks}</td>
                    <td className="px-3 py-3">
                      <span
                        className={
                          candidate.qualified
                            ? "font-semibold text-teal-800"
                            : "font-semibold text-red-700"
                        }
                      >
                        {candidate.qualified ? "Qualified" : "Not qualified"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {candidate.qualificationReasons.length > 0
                        ? candidate.qualificationReasons.join(" ")
                        : "Meets rules"}
                    </td>
                    {hasCandidateActions && (
                      <td className="min-w-60 px-3 py-3">
                        {candidate.correctionStatus === "REJECTED" ? (
                          <div className="text-xs leading-5 text-red-800">
                            <strong>Returned to Training Centre</strong>
                            <p className="mb-0 mt-1">
                              {candidate.rejection?.reason ??
                                "Correction is required."}
                            </p>
                          </div>
                        ) : correctionStage ? (
                          canReviewCorrection ? (
                            <div className="grid gap-2">
                              <button
                                className={primaryActionClass}
                                disabled={
                                  approvingCandidateId === candidate.id ||
                                  rejectingCandidateId === candidate.id
                                }
                                onClick={() =>
                                  void onCorrectionApproval(
                                    candidate.id,
                                    correctionStage,
                                  )
                                }
                                type="button"
                              >
                                {approvingCandidateId === candidate.id
                                  ? "Approving…"
                                  : "Approve corrected candidate"}
                              </button>
                              <textarea
                                aria-label={`Rejection reason for corrected ${candidate.fullName}`}
                                className={`${inputClass} min-h-16 resize-y`}
                                maxLength={1000}
                                onChange={(event) =>
                                  setCandidateReasons((current) => ({
                                    ...current,
                                    [candidate.id]: event.target.value,
                                  }))
                                }
                                placeholder="Reason required to reject again"
                                value={candidateReasons[candidate.id] ?? ""}
                              />
                              <button
                                className={dangerActionClass}
                                disabled={
                                  rejectingCandidateId === candidate.id ||
                                  approvingCandidateId === candidate.id ||
                                  !candidateReasons[candidate.id]?.trim()
                                }
                                onClick={() =>
                                  void onCandidateRejection(
                                    candidate.id,
                                    correctionStage,
                                    (candidateReasons[candidate.id] ?? "").trim(),
                                  )
                                }
                                type="button"
                              >
                                {rejectingCandidateId === candidate.id
                                  ? "Rejecting…"
                                  : "Reject corrected candidate"}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-600">
                              Awaiting {correctionStage.toLowerCase()} review
                            </span>
                          )
                        ) : candidate.correctionStatus === "APPROVED" ? (
                          <span className="text-xs font-semibold text-teal-800">
                            Correction approved
                          </span>
                        ) : canDecide ? (
                          <div className="grid gap-2">
                            <textarea
                              aria-label={`Rejection reason for ${candidate.fullName}`}
                              className={`${inputClass} min-h-16 resize-y`}
                              maxLength={1000}
                              onChange={(event) =>
                                setCandidateReasons((current) => ({
                                  ...current,
                                  [candidate.id]: event.target.value,
                                }))
                              }
                              placeholder="Reason required"
                              value={candidateReasons[candidate.id] ?? ""}
                            />
                            <button
                              className={dangerActionClass}
                              disabled={
                                rejectingCandidateId === candidate.id ||
                                !candidateReasons[candidate.id]?.trim()
                              }
                              onClick={() =>
                                void onCandidateRejection(
                                  candidate.id,
                                  detail.status === "DISTRICT_REVIEW"
                                    ? "DISTRICT"
                                    : "STATE",
                                  (candidateReasons[candidate.id] ?? "").trim(),
                                )
                              }
                              type="button"
                            >
                              {rejectingCandidateId === candidate.id
                                ? "Rejecting…"
                                : "Reject candidate"}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className={panelClass} aria-labelledby="history-title">
        <h4 id="history-title" className="font-semibold text-slate-950">
          Approval history
        </h4>
        {detail.approvals.length === 0 ? (
          <p className="mb-0 mt-2 text-sm text-slate-500">
            No reviewer decisions have been recorded.
          </p>
        ) : (
          <ol className="mt-4 grid gap-3">
            {detail.approvals.map((approval) => (
              <li
                className="rounded-xl border border-slate-200 px-4 py-3"
                key={approval.id}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm text-slate-900">
                    {approval.stage} · {approval.decision.replace("_", " ")}
                  </strong>
                  <time className="text-xs text-slate-500">
                    {new Date(approval.createdAt).toLocaleString()}
                  </time>
                </div>
                <p className="mb-0 mt-1 text-xs text-slate-600">
                  Recorded by: {approval.actorId}
                  {approval.reason && ` · ${approval.reason}`}
                </p>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function StatusBadge({ status }: { status: BatchStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wide ${statusClass[status]}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

function InfoCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 px-3 py-3">
      <strong className="block text-lg text-slate-950">{value}</strong>
      <span className="text-xs text-slate-500">{label}</span>
    </div>
  );
}
