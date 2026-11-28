import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ApiRequestError } from "../../api";
import { useAuth } from "./AuthContext";

const demoAccounts = [
  {
    label: "State Officer",
    email: "state.officer@skillpass.local",
    password: "SkillPass-State-Demo",
  },
  {
    label: "District Officer",
    email: "district.officer@skillpass.local",
    password: "SkillPass-District-Demo",
  },
  {
    label: "Training Centre",
    email: "training.centre@skillpass.local",
    password: "SkillPass-Centre-Demo",
  },
] as const;

const roleButtonClass =
  "min-h-12 w-full rounded-lg border border-slate-200 bg-white px-4 py-3 text-left text-sm font-semibold text-slate-800 transition hover:border-teal-300 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50";

export function LoginPage() {
  const { signIn, user, errorMessage: sessionError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (user) {
    return <p className="text-sm text-slate-600">Opening your workspace…</p>;
  }

  async function handleSignIn(email: string, password: string) {
    setErrorMessage("");
    setIsSubmitting(true);
    try {
      await signIn(email, password);
      const target = (location.state as { from?: string } | null)?.from;
      navigate(target ?? "/", { replace: true });
    } catch (error) {
      setErrorMessage(
        error instanceof ApiRequestError || error instanceof Error
          ? error.message
          : "Could not sign in.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-xs font-bold tracking-[0.16em] text-teal-700">
        NAVODAYA SKILLS MISSION
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
        Sign in to SkillPass
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Choose your staff role to open its workspace.
      </p>

      {(errorMessage || sessionError) && (
        <p
          className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          role="alert"
        >
          {errorMessage || sessionError}
        </p>
      )}

      <ul className="mt-6 grid list-none gap-3 p-0">
        {demoAccounts.map((account) => (
          <li key={account.label}>
            <button
              className={roleButtonClass}
              disabled={isSubmitting}
              onClick={() => void handleSignIn(account.email, account.password)}
              type="button"
            >
              {isSubmitting ? "Signing in…" : account.label}
            </button>
          </li>
        ))}
      </ul>

    </section>
  );
}
