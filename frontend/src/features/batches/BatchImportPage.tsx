import { useEffect, useState, type FormEvent } from "react";
import {
  ApiRequestError,
  createCourse,
  createRuleVersion,
  listCandidateCorrections,
  importBatch,
  listBatches,
  listCourses,
  submitCandidateCorrection,
  submitBatch,
  type BatchImportResult,
  type BatchRowError,
  type CandidateCorrection,
  type CandidateCorrectionInput,
  type Course,
  type DemoRole,
} from "../../api";

type CourseFormValues = {
  name: string;
  code: string;
  minimumAttendance: string;
  minimumMarks: string;
  minimumPracticalMark: string;
};

const emptyCourseForm: CourseFormValues = {
  name: "",
  code: "",
  minimumAttendance: "",
  minimumMarks: "",
  minimumPracticalMark: "",
};

const panelClass =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7";
const labelClass = "grid min-w-0 gap-2 text-sm font-medium text-slate-700";
const inputClass =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-teal-700 focus:ring-4 focus:ring-teal-700/10";
const primaryButtonClass =
  "inline-flex min-h-11 w-fit items-center justify-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-not-allowed disabled:opacity-50";

function ruleInput(values: CourseFormValues) {
  return {
    minimumAttendance: Number(values.minimumAttendance),
    minimumMarks: Number(values.minimumMarks),
    minimumPracticalMark:
      values.minimumPracticalMark.trim() === ""
        ? null
        : Number(values.minimumPracticalMark),
  };
}

export function BatchImportPage({
  role,
}: {
  role: Extract<DemoRole, "STATE_OFFICER" | "TRAINING_CENTRE">;
}) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [knownCenterIds, setKnownCenterIds] = useState<string[]>([]);
  const [corrections, setCorrections] = useState<CandidateCorrection[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [courseForm, setCourseForm] = useState(emptyCourseForm);
  const [centerId, setCenterId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<BatchImportResult | null>(null);
  const [rowErrors, setRowErrors] = useState<BatchRowError[]>([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingCourse, setIsSavingCourse] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingCorrections, setIsLoadingCorrections] = useState(false);
  const [savingCorrectionId, setSavingCorrectionId] = useState("");

  async function refreshCourses(selectCourseId?: string) {
    const nextCourses = await listCourses();
    setCourses(nextCourses);
    setSelectedCourseId((current) => {
      if (
        selectCourseId &&
        nextCourses.some((course) => course.id === selectCourseId)
      ) {
        return selectCourseId;
      }
      if (nextCourses.some((course) => course.id === current)) {
        return current;
      }
      return nextCourses[0]?.id ?? "";
    });
  }

  useEffect(() => {
    let active = true;
    listCourses()
      .then((loadedCourses) => {
        if (active) {
          setCourses(loadedCourses);
          setSelectedCourseId(loadedCourses[0]?.id ?? "");
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error ? error.message : "Could not load courses.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (role !== "TRAINING_CENTRE") {
      return;
    }

    let active = true;
    listBatches()
      .then((batches) => {
        if (active) {
          setKnownCenterIds(
            [...new Set(batches.map((batch) => batch.centerId))].sort(),
          );
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Could not load known training centres.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [role]);

  useEffect(() => {
    if (role !== "TRAINING_CENTRE") {
      return;
    }

    let active = true;
    setIsLoadingCorrections(true);
    listCandidateCorrections()
      .then((loadedCorrections) => {
        if (active) {
          setCorrections(loadedCorrections);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Could not load rejected candidates.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsLoadingCorrections(false);
        }
      });

    return () => {
      active = false;
    };
  }, [role]);

  const selectedCourse = courses.find((course) => course.id === selectedCourseId);

  async function handleCreateCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSavingCourse(true);
    setErrorMessage("");
    try {
      const course = await createCourse({
        name: courseForm.name,
        code: courseForm.code,
        rule: ruleInput(courseForm),
      });
      await refreshCourses(course.id);
      setCourseForm(emptyCourseForm);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not create the course.",
      );
    } finally {
      setIsSavingCourse(false);
    }
  }

  async function handleSaveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCourse) {
      return;
    }

    setIsSavingCourse(true);
    setErrorMessage("");
    try {
      await createRuleVersion(selectedCourse.id, ruleInput(courseForm));
      await refreshCourses(selectedCourse.id);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not save course rules.",
      );
    } finally {
      setIsSavingCourse(false);
    }
  }

  async function handleImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !selectedCourse) {
      return;
    }

    setIsImporting(true);
    setErrorMessage("");
    setRowErrors([]);
    setResult(null);
    try {
      setResult(
        await importBatch({
          courseId: selectedCourse.id,
          centerId,
          file,
        }),
      );
    } catch (error) {
      if (error instanceof ApiRequestError) {
        setErrorMessage(error.message);
        setRowErrors(error.rowErrors);
      } else {
        setErrorMessage(
          error instanceof Error ? error.message : "Could not import the CSV file.",
        );
      }
    } finally {
      setIsImporting(false);
    }
  }

  async function handleSubmitBatch() {
    if (!result || role !== "TRAINING_CENTRE") {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");
    try {
      const submitted = await submitBatch(result.batch.id);
      setResult((current) =>
        current
          ? {
              ...current,
              batch: { ...current.batch, status: submitted.status },
            }
          : null,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not submit the batch.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmitCorrection(
    correction: CandidateCorrection,
    input: CandidateCorrectionInput,
  ) {
    setSavingCorrectionId(correction.candidate.id);
    setErrorMessage("");
    try {
      await submitCandidateCorrection(
        correction.batch.id,
        correction.candidate.id,
        input,
      );
      setCorrections((current) =>
        current.filter((item) => item.candidate.id !== correction.candidate.id),
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not submit the candidate correction.",
      );
    } finally {
      setSavingCorrectionId("");
    }
  }

  function updateCourseForm(field: keyof CourseFormValues, value: string) {
    setCourseForm((current) => ({ ...current, [field]: value }));
  }

  if (isLoading) {
    return <p className="py-12 text-sm text-slate-500">Loading courses…</p>;
  }

  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
          {role === "STATE_OFFICER"
            ? "Course and qualifying rules"
            : "Upload student results"}
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          {role === "STATE_OFFICER"
            ? "Create courses and publish their approved qualifying rules for training centres."
            : "Choose a course published by a State Officer, select your training centre, and upload its student results."}
        </p>
      </section>

      {errorMessage && (
        <div
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          role="alert"
        >
          <strong>Something needs attention</strong>
          <p className="mb-0 mt-1">{errorMessage}</p>
        </div>
      )}

      <section className={panelClass} aria-labelledby="course-section-title">
        <div className="mb-6 flex items-start gap-3">
          <StepNumber number="1" />
          <div>
            <h3 id="course-section-title" className="text-lg font-semibold">
              {role === "STATE_OFFICER"
                ? "Manage shared course catalogue"
                : "Choose a published course"}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {role === "STATE_OFFICER"
                ? "Only the State Officer demo role can create courses or qualifying rules."
                : "Courses and current rule versions are shared from the State Officer catalogue."}
            </p>
          </div>
        </div>

        {role === "TRAINING_CENTRE" && courses.length === 0 && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            No courses are available yet. Ask a State Officer to create and publish
            the required course and qualifying rules.
          </p>
        )}

        {courses.length > 0 && (
          <>
            <label className={labelClass}>
              Course
              <select
                className={inputClass}
                value={selectedCourseId}
                onChange={(event) => {
                  setSelectedCourseId(event.target.value);
                  setResult(null);
                }}
              >
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.code} — {course.name}
                  </option>
                ))}
              </select>
            </label>

            {selectedCourse?.currentRule && (
              <div className="mt-4 grid gap-1 rounded-xl border border-teal-100 bg-teal-50/60 px-4 py-3 text-sm">
                <strong className="text-teal-950">
                  Active rule · Version {selectedCourse.currentRule.version}
                </strong>
                <span className="text-slate-600">
                  Attendance ≥ {selectedCourse.currentRule.minimumAttendance}% ·
                  Marks ≥ {selectedCourse.currentRule.minimumMarks}
                  {selectedCourse.currentRule.minimumPracticalMark !== null &&
                    ` · Practical ≥ ${selectedCourse.currentRule.minimumPracticalMark}`}
                </span>
              </div>
            )}

            {role === "STATE_OFFICER" && <details className="mt-5 border-t border-slate-100 pt-4">
              <summary className="w-fit cursor-pointer text-sm font-semibold text-teal-800">
                Create a new rule version
              </summary>
              <p className="my-3 text-sm leading-5 text-slate-600">
                Existing versions remain unchanged. The new version applies to
                future batch imports.
              </p>
              <form className="grid gap-4" onSubmit={handleSaveRule}>
                <RuleFields values={courseForm} onChange={updateCourseForm} />
                <button
                  className={`${primaryButtonClass} border border-teal-200 bg-white text-teal-800 hover:bg-teal-50`}
                  disabled={isSavingCourse}
                >
                  {isSavingCourse ? "Saving…" : "Save new rule version"}
                </button>
              </form>
            </details>}
          </>
        )}

        {role === "STATE_OFFICER" && <details
          className="mt-5 border-t border-slate-100 pt-4"
          open={courses.length === 0}
        >
          <summary className="w-fit cursor-pointer text-sm font-semibold text-teal-800">
            {courses.length === 0 ? "Create your first course" : "Add a course"}
          </summary>
          <p className="my-3 text-sm leading-5 text-slate-600">
            Use the thresholds approved by your programme. SkillPass does not
            assume policy defaults.
          </p>
          <form className="grid gap-4" onSubmit={handleCreateCourse}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={labelClass}>
                Course name
                <input
                  className={inputClass}
                  required
                  maxLength={160}
                  value={courseForm.name}
                  onChange={(event) => updateCourseForm("name", event.target.value)}
                  placeholder="e.g. Solar Panel Installation"
                />
              </label>
              <label className={labelClass}>
                Course code
                <input
                  className={inputClass}
                  required
                  maxLength={32}
                  pattern="[A-Za-z0-9_-]+"
                  value={courseForm.code}
                  onChange={(event) => updateCourseForm("code", event.target.value)}
                  placeholder="e.g. SOLAR-01"
                />
              </label>
            </div>
            <RuleFields values={courseForm} onChange={updateCourseForm} />
            <button className={primaryButtonClass} disabled={isSavingCourse}>
              {isSavingCourse ? "Creating…" : "Create course"}
            </button>
          </form>
        </details>}
      </section>

      {role === "TRAINING_CENTRE" && (
        <section className={panelClass} aria-labelledby="corrections-title">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 id="corrections-title" className="text-lg font-semibold">
                Candidate corrections
              </h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Correct rejected candidate records and resubmit them. Each corrected
                candidate returns to District review.
              </p>
            </div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
              {corrections.length} to correct
            </span>
          </div>

          {isLoadingCorrections ? (
            <p className="text-sm text-slate-500">Loading candidate corrections…</p>
          ) : corrections.length === 0 ? (
            <p className="mb-0 rounded-xl border border-dashed border-slate-300 px-4 py-6 text-sm text-slate-600">
              No rejected candidates need correction.
            </p>
          ) : (
            <div className="grid gap-4">
              {corrections.map((correction) => (
                <CandidateCorrectionCard
                  correction={correction}
                  isSaving={savingCorrectionId === correction.candidate.id}
                  key={correction.candidate.id}
                  onSubmit={handleSubmitCorrection}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {role === "TRAINING_CENTRE" && <section className={panelClass} aria-labelledby="upload-section-title">
        <div className="mb-6 flex items-start gap-3">
          <StepNumber number="2" />
          <div>
            <h3 id="upload-section-title" className="text-lg font-semibold">
              Import candidate spreadsheet
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              A fully valid CSV becomes a draft batch for review.
            </p>
          </div>
        </div>

        <div className="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-slate-50 px-4 py-3 text-sm leading-6 text-slate-600">
          <span>
            CSV columns: <code className="text-slate-800">fullName, phone, attendance, marks</code>.
          </span>
          <span>
            <code className="text-slate-800">practicalMark</code> is optional
            unless required by the course rule.
          </span>
          <a
            className="font-semibold text-teal-800 underline decoration-teal-300 underline-offset-2 hover:text-teal-950"
            href="/candidate-batch-template.csv"
            download
          >
            Download template
          </a>
        </div>

        <form className="grid max-w-2xl gap-4" onSubmit={handleImport}>
          <label className={labelClass}>
            Training centre
            <input
              className={inputClass}
              required
              maxLength={80}
              list="known-training-centres"
              value={centerId}
              onChange={(event) => setCenterId(event.target.value)}
              placeholder="Choose an existing centre or enter its identifier"
            />
            <datalist id="known-training-centres">
              {knownCenterIds.map((knownCenterId) => (
                <option key={knownCenterId} value={knownCenterId} />
              ))}
            </datalist>
            <span className="text-xs font-normal text-slate-500">
              Existing centre IDs from previous batches are suggested; enter the
              centre ID for its first upload.
            </span>
          </label>
          <label className={labelClass}>
            Candidate CSV
            <input
              className={`${inputClass} file:mr-3 file:rounded-md file:border-0 file:bg-teal-50 file:px-3 file:py-1 file:text-sm file:font-semibold file:text-teal-800`}
              required
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setRowErrors([]);
                setResult(null);
              }}
            />
            <span className="text-xs font-normal text-slate-500">
              Maximum size 10 MB. Invalid files are not retained.
            </span>
          </label>
          <button
            className={primaryButtonClass}
            disabled={!selectedCourse || !file || isImporting}
          >
            {isImporting ? "Checking and importing…" : "Validate and preview"}
          </button>
        </form>
      </section>}

      {rowErrors.length > 0 && (
        <section
          className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-950 sm:p-7"
          aria-labelledby="errors-title"
        >
          <h3 id="errors-title" className="text-lg font-semibold">
            CSV needs changes
          </h3>
          <p className="mb-4 mt-1 text-sm">
            No batch was created and the uploaded file was not stored.
          </p>
          <ul className="grid list-inside list-disc gap-2 text-sm">
            {rowErrors.map((error, index) => (
              <li key={`${error.row}-${error.field}-${index}`}>
                Row {error.row}, {error.field}: {error.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {result && (
        <BatchResult
          isSubmitting={isSubmitting}
          onSubmit={handleSubmitBatch}
          result={result}
          role={role}
        />
      )}
    </div>
  );
}

function StepNumber({ number }: { number: string }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-50 text-sm font-bold text-teal-800">
      {number}
    </span>
  );
}

function CandidateCorrectionCard({
  correction,
  isSaving,
  onSubmit,
}: {
  correction: CandidateCorrection;
  isSaving: boolean;
  onSubmit: (
    correction: CandidateCorrection,
    input: CandidateCorrectionInput,
  ) => Promise<void>;
}) {
  const [fullName, setFullName] = useState(correction.candidate.fullName);
  const [phone, setPhone] = useState(correction.candidate.phone);
  const [attendance, setAttendance] = useState(
    String(correction.candidate.attendance),
  );
  const [marks, setMarks] = useState(String(correction.candidate.marks));
  const [practicalMark, setPracticalMark] = useState(
    correction.candidate.practicalMark?.toString() ?? "",
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void onSubmit(correction, {
      fullName,
      phone,
      attendance: Number(attendance),
      marks: Number(marks),
      ...(practicalMark.trim()
        ? { practicalMark: Number(practicalMark) }
        : {}),
    });
  }

  return (
    <article className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-1 text-xs font-bold tracking-wide text-amber-900">
            {correction.batch.course.code} · Centre {correction.batch.centerId}
          </p>
          <h4 className="font-semibold text-slate-950">
            Correct {correction.candidate.fullName}
          </h4>
        </div>
        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950">
          Rejected at {correction.rejection.stage}
        </span>
      </div>

      <p className="mb-4 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm leading-5 text-slate-700">
        <strong>Officer’s reason:</strong> {correction.rejection.reason}
      </p>

      <p className="mb-4 text-xs leading-5 text-slate-600">
        Applied rule: attendance ≥ {correction.batch.ruleVersion.minimumAttendance}% ·
        marks ≥ {correction.batch.ruleVersion.minimumMarks}
        {correction.batch.ruleVersion.minimumPracticalMark !== null &&
          ` · practical ≥ ${correction.batch.ruleVersion.minimumPracticalMark}`}
      </p>

      <form className="grid gap-4" onSubmit={handleSubmit}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className={labelClass}>
            Candidate name
            <input
              className={inputClass}
              maxLength={200}
              onChange={(event) => setFullName(event.target.value)}
              required
              value={fullName}
            />
          </label>
          <label className={labelClass}>
            Mobile number
            <input
              className={inputClass}
              maxLength={20}
              onChange={(event) => setPhone(event.target.value)}
              pattern="\+?[0-9()\-\s]{7,20}"
              required
              value={phone}
            />
          </label>
          <label className={labelClass}>
            Attendance (%)
            <input
              className={inputClass}
              max="100"
              min="0"
              onChange={(event) => setAttendance(event.target.value)}
              required
              step="0.01"
              type="number"
              value={attendance}
            />
          </label>
          <label className={labelClass}>
            Marks
            <input
              className={inputClass}
              min="0"
              onChange={(event) => setMarks(event.target.value)}
              required
              step="1"
              type="number"
              value={marks}
            />
          </label>
          <label className={labelClass}>
            Practical mark (optional)
            <input
              className={inputClass}
              min="0"
              onChange={(event) => setPracticalMark(event.target.value)}
              step="1"
              type="number"
              value={practicalMark}
            />
          </label>
        </div>
        <button className={primaryButtonClass} disabled={isSaving}>
          {isSaving ? "Submitting correction…" : "Submit corrected candidate"}
        </button>
      </form>
    </article>
  );
}

function RuleFields({
  values,
  onChange,
}: {
  values: CourseFormValues;
  onChange: (field: keyof CourseFormValues, value: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className={labelClass}>
        Minimum attendance (%)
        <input
          className={inputClass}
          required
          type="number"
          min="0"
          max="100"
          step="0.01"
          value={values.minimumAttendance}
          onChange={(event) => onChange("minimumAttendance", event.target.value)}
        />
      </label>
      <label className={labelClass}>
        Minimum marks
        <input
          className={inputClass}
          required
          type="number"
          min="0"
          step="1"
          value={values.minimumMarks}
          onChange={(event) => onChange("minimumMarks", event.target.value)}
        />
      </label>
      <label className={labelClass}>
        Minimum practical mark (optional)
        <input
          className={inputClass}
          type="number"
          min="0"
          step="1"
          value={values.minimumPracticalMark}
          onChange={(event) => onChange("minimumPracticalMark", event.target.value)}
          placeholder="No threshold"
        />
      </label>
    </div>
  );
}

function BatchResult({
  result,
  role,
  isSubmitting,
  onSubmit,
}: {
  result: BatchImportResult;
  role: DemoRole;
  isSubmitting: boolean;
  onSubmit: () => void;
}) {
  return (
    <section className={panelClass} aria-labelledby="result-title">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold tracking-[0.14em] text-teal-800">
            BATCH QUALIFICATION PREVIEW
          </p>
          <h3 id="result-title" className="text-xl font-semibold">
            {result.batch.course.name}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Centre {result.batch.centerId} · Rule version {result.batch.ruleVersion.version}
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold tracking-wide text-slate-700">
          {result.batch.status}
        </span>
      </div>

      <div className="mb-5 grid grid-cols-3 gap-3">
        <SummaryValue label="Candidates" value={result.summary.total} />
        <SummaryValue label="Qualified" value={result.summary.qualified} />
        <SummaryValue label="Not qualified" value={result.summary.notQualified} />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="px-3 py-3 font-semibold">Candidate</th>
              <th className="px-3 py-3 font-semibold">Attendance</th>
              <th className="px-3 py-3 font-semibold">Marks</th>
              <th className="px-3 py-3 font-semibold">Result</th>
              <th className="px-3 py-3 font-semibold">Reason</th>
            </tr>
          </thead>
          <tbody>
            {result.candidates.map((candidate) => (
              <tr
                className="border-b border-slate-100 last:border-0"
                key={`${candidate.row}-${candidate.fullName}`}
              >
                <td className="px-3 py-3 font-medium">{candidate.fullName}</td>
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
                  {candidate.reasons.length > 0
                    ? candidate.reasons.join(" ")
                    : "Meets rules"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mb-0 mt-5 text-sm leading-6 text-slate-600">
        Original file <strong className="text-slate-800">{result.batch.sourceFileName}</strong>{" "}
        saved privately at{" "}
        <code className="break-all text-teal-900">{result.batch.storedFilePath}</code>.
        {result.batch.status === "DRAFT"
          ? " Review the preview before submitting it to district review."
          : " This batch has been submitted to district review."}
      </p>
      {role === "TRAINING_CENTRE" && result.batch.status === "DRAFT" && (
        <button
          className={`${primaryButtonClass} mt-4`}
          disabled={isSubmitting}
          onClick={onSubmit}
          type="button"
        >
          {isSubmitting ? "Submitting…" : "Submit to district"}
        </button>
      )}
    </section>
  );
}

function SummaryValue({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid gap-1 rounded-xl border border-slate-200 px-3 py-4 sm:px-4">
      <strong className="text-xl text-slate-950">{value}</strong>
      <span className="text-xs text-slate-500 sm:text-sm">{label}</span>
    </div>
  );
}
