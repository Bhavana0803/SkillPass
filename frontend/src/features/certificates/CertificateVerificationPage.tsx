import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ApiRequestError,
  verifyCertificate,
  type VerifiedCertificate,
} from "../../api";

export function CertificateVerificationPage() {
  const { certificateNo = "" } = useParams();
  const [certificate, setCertificate] = useState<VerifiedCertificate | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setErrorMessage("");
    verifyCertificate(certificateNo)
      .then((result) => {
        if (active) {
          setCertificate(result);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCertificate(null);
          setErrorMessage(
            error instanceof ApiRequestError || error instanceof Error
              ? error.message
              : "Could not verify this certificate.",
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
  }, [certificateNo]);

  return (
    <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-xs font-bold tracking-[0.16em] text-teal-700">
        PUBLIC VERIFICATION
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
        Certificate verification
      </h1>
      {isLoading ? (
        <p className="mt-5 text-sm text-slate-600">Checking certificate…</p>
      ) : errorMessage ? (
        <div
          className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          role="alert"
        >
          <strong>Verification could not be completed</strong>
          <p className="mb-0 mt-1">{errorMessage}</p>
        </div>
      ) : certificate ? (
        <div
          className={`mt-5 rounded-xl border p-5 ${
            certificate.status === "VALID"
              ? "border-teal-200 bg-teal-50 text-teal-950"
              : "border-red-200 bg-red-50 text-red-950"
          }`}
        >
          <p className="text-sm font-bold tracking-wide">
            {certificate.status === "VALID"
              ? "VALID CERTIFICATE"
              : "CERTIFICATE NOT VALID"}
          </p>
          <h2 className="mt-3 text-xl font-semibold">{certificate.candidateName}</h2>
          <p className="mb-0 mt-1">{certificate.course.name}</p>
          <p className="mb-0 mt-3 break-all font-mono text-sm">
            {certificate.certificateNo}
          </p>
          <p className="mb-0 mt-2 text-sm">
            Issued {new Date(certificate.issuedAt).toLocaleDateString()}
          </p>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap gap-4 text-sm font-semibold text-teal-800">
        <Link className="underline underline-offset-2" to="/candidate/certificates">
          Certificate lookup
        </Link>
      </div>
    </section>
  );
}
