import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import {
  ApiRequestError,
  lookupCertificates,
  type CandidateCertificate,
} from "../../api";

const inputClass =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-4 focus:ring-teal-700/10";

export function CandidateCertificatesPage() {
  const [phone, setPhone] = useState("");
  const [certificates, setCertificates] = useState<CandidateCertificate[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSearching, setIsSearching] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSearching(true);
    setErrorMessage("");
    setHasSearched(false);
    try {
      const result = await lookupCertificates(phone);
      setCertificates(result.certificates);
      setHasSearched(true);
    } catch (error) {
      setCertificates([]);
      setErrorMessage(
        error instanceof ApiRequestError || error instanceof Error
          ? error.message
          : "Could not look up certificates.",
      );
    } finally {
      setIsSearching(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-bold tracking-[0.16em] text-teal-700">
          PUBLIC CERTIFICATE ACCESS
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
          Find your certificates
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Enter the mobile number used in your training-centre records. Only
          certificates issued after State Officer approval are shown.
        </p>

        <form className="mt-6 flex max-w-xl flex-col gap-3 sm:flex-row" onSubmit={handleSubmit}>
          <label className="grid flex-1 gap-2 text-sm font-medium text-slate-700">
            Mobile number
            <input
              autoComplete="tel"
              className={inputClass}
              inputMode="tel"
              maxLength={24}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="Enter your mobile number"
              required
              value={phone}
            />
          </label>
          <button
            className="min-h-11 self-end rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isSearching}
            type="submit"
          >
            {isSearching ? "Searching…" : "Search"}
          </button>
        </form>

      </section>

      {errorMessage && (
        <p
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          role="alert"
        >
          {errorMessage}
        </p>
      )}

      {hasSearched && certificates.length === 0 && (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center">
          <h2 className="font-semibold text-slate-900">No certificates found</h2>
          <p className="mb-0 mt-1 text-sm text-slate-600">
            Check the number and try again. Certificates appear here after final
            State Officer approval.
          </p>
        </section>
      )}

      {certificates.length > 0 && (
        <section aria-label="Certificates" className="grid gap-6">
          {certificates.map((certificate) => (
            <CertificateCard
              certificate={certificate}
              key={certificate.certificateNo}
            />
          ))}
        </section>
      )}
    </div>
  );
}

function CertificateCard({
  certificate,
}: {
  certificate: CandidateCertificate;
}) {
  const verificationUrl = `${window.location.origin}/verify/${encodeURIComponent(certificate.certificateNo)}`;

  return (
    <article className="mx-auto w-full max-w-5xl rounded-2xl border-[6px] border-double border-teal-900 bg-amber-50 p-2 shadow-lg">
      <div className="relative flex min-h-[520px] flex-col overflow-hidden border border-amber-700/70 bg-[#fffdf7] px-5 py-7 text-center sm:px-10 sm:py-9 lg:aspect-[1.414] lg:min-h-0">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 border border-amber-700/30"
        />
        <div className="relative z-10 flex flex-1 flex-col items-center">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full border-2 border-teal-800 text-lg font-bold text-teal-900">
              S
            </span>
            <div className="text-left">
              <p className="mb-0 text-xs font-bold tracking-[0.18em] text-teal-900">
                NAVODAYA SKILLS MISSION
              </p>
              <p className="mb-0 mt-1 text-[10px] tracking-[0.2em] text-slate-500">
                SKILLPASS CERTIFICATION
              </p>
            </div>
          </div>

          <div className="mt-8 sm:mt-10">
            <p className="mb-2 text-xs font-semibold tracking-[0.25em] text-amber-800">
              CERTIFICATE OF ACHIEVEMENT
            </p>
            <h2 className="font-serif text-3xl font-semibold text-teal-950 sm:text-4xl">
              Certificate
            </h2>
            <p className="mb-0 mt-5 text-sm text-slate-600">
              This is to certify that
            </p>
            <p className="mb-0 mt-2 break-words font-serif text-2xl font-semibold text-slate-950 sm:text-3xl">
              {certificate.candidateName}
            </p>
            <div className="mx-auto mt-3 h-px w-3/4 max-w-md bg-amber-700/60" />
            <p className="mx-auto mb-0 mt-4 max-w-2xl text-sm leading-6 text-slate-700 sm:text-base">
              has successfully completed the training and assessment requirements
              for
            </p>
            <p className="mb-0 mt-2 font-serif text-xl font-semibold text-teal-900 sm:text-2xl">
              {certificate.course.name}
            </p>
            <p className="mb-0 mt-2 text-xs font-semibold tracking-wider text-slate-500">
              COURSE {certificate.course.code}
            </p>
          </div>

          <div className="mt-auto grid w-full grid-cols-1 items-end gap-6 pt-8 text-left sm:grid-cols-[1fr_auto_1fr]">
            <div className="text-center sm:text-left">
              <p className="mb-1 text-xs text-slate-500">Date of issue</p>
              <p className="mb-0 text-sm font-semibold text-slate-800">
                {new Date(certificate.issuedAt).toLocaleDateString()}
              </p>
            </div>
            <div className="order-first flex flex-col items-center sm:order-none">
              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <QRCodeSVG
                  aria-label={`Verification QR code for ${certificate.certificateNo}`}
                  value={verificationUrl}
                  size={88}
                />
              </div>
              <p className="mb-0 mt-1 text-[10px] font-medium tracking-wide text-slate-500">
                SCAN TO VERIFY
              </p>
            </div>
            <div className="text-center sm:text-right">
              <p className="mb-1 text-xs text-slate-500">Certificate number</p>
              <p className="mb-0 break-all font-mono text-xs font-semibold text-slate-800">
                {certificate.certificateNo}
              </p>
              <Link
                className="mt-2 inline-flex text-xs font-semibold text-teal-800 underline underline-offset-2"
                to={`/verify/${encodeURIComponent(certificate.certificateNo)}`}
              >
                Verify certificate
              </Link>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
