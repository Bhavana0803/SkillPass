import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { lazy, Suspense, type ReactNode } from "react";
import type { DemoRole } from "./api";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { LoginPage } from "./features/auth/LoginPage";
import { ApprovalWorkspace } from "./features/approvals/ApprovalWorkspace";
import { BatchImportPage } from "./features/batches/BatchImportPage";

const CandidateCertificatesPage = lazy(() =>
  import("./features/certificates/CandidateCertificatesPage").then((module) => ({
    default: module.CandidateCertificatesPage,
  })),
);
const CertificateVerificationPage = lazy(() =>
  import("./features/certificates/CertificateVerificationPage").then((module) => ({
    default: module.CertificateVerificationPage,
  })),
);
const navigationClass =
  "rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950";

function homeForRole(role: DemoRole): string {
  switch (role) {
    case "STATE_OFFICER":
      return "/state-officer/courses";
    case "DISTRICT_OFFICER":
      return "/district-officer/reviews";
    case "TRAINING_CENTRE":
      return "/training-centre/uploads";
  }
}

function RequireRole({
  role,
  children,
}: {
  role: DemoRole;
  children: ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <p className="text-sm text-slate-600">Restoring your session…</p>;
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (user.role !== role) {
    return <Navigate to={homeForRole(user.role)} replace />;
  }
  return children;
}

function LoginRoute() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return <p className="text-sm text-slate-600">Restoring your session…</p>;
  }
  return user ? <Navigate to={homeForRole(user.role)} replace /> : <LoginPage />;
}

function AppLayout() {
  const { user, isLoading, signOut } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-20 max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link className="flex items-center gap-3 font-bold tracking-tight" to="/">
            <span className="grid size-9 place-items-center rounded-xl bg-teal-700 text-lg text-white">
              S
            </span>
            <span className="text-xl">SkillPass</span>
          </Link>

          <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-1">
            <NavLink className={navigationClass} to="/candidate/certificates">
              Certificates
            </NavLink>
            {user?.role === "STATE_OFFICER" && (
              <>
                <NavLink className={navigationClass} to="/state-officer/courses">
                  Courses
                </NavLink>
                <NavLink className={navigationClass} to="/state-officer/approvals">
                  State approvals
                </NavLink>
              </>
            )}
            {user?.role === "DISTRICT_OFFICER" && (
              <NavLink className={navigationClass} to="/district-officer/reviews">
                District review
              </NavLink>
            )}
            {user?.role === "TRAINING_CENTRE" && (
              <NavLink className={navigationClass} to="/training-centre/uploads">
                Upload students
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <>
                <span className="hidden text-right text-xs sm:block">
                  <strong className="block text-slate-800">{user.displayName}</strong>
                  <span className="text-slate-500">{user.email}</span>
                </span>
                <button
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  onClick={() => void signOut()}
                  type="button"
                >
                  Sign out
                </button>
              </>
            ) : !isLoading ? (
              <Link
                className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white transition hover:bg-teal-800"
                to="/login"
              >
                Staff sign in
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <Suspense fallback={<p className="text-sm text-slate-600">Loading page…</p>}>
          <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<LoginRoute />} />
          <Route
            path="/candidate/certificates"
            element={<CandidateCertificatesPage />}
          />
          <Route
            path="/verify/:certificateNo"
            element={<CertificateVerificationPage />}
          />
          <Route
            path="/state-officer/courses"
            element={
              <RequireRole role="STATE_OFFICER">
                <PageTitle title="Courses and qualifying rules">
                  <BatchImportPage role="STATE_OFFICER" />
                </PageTitle>
              </RequireRole>
            }
          />
          <Route
            path="/state-officer/approvals"
            element={
              <RequireRole role="STATE_OFFICER">
                <PageTitle title="State Officer approvals">
                  <ApprovalWorkspace role="STATE_OFFICER" />
                </PageTitle>
              </RequireRole>
            }
          />
          <Route
            path="/district-officer/reviews"
            element={
              <RequireRole role="DISTRICT_OFFICER">
                <PageTitle title="District Officer review">
                  <ApprovalWorkspace role="DISTRICT_OFFICER" />
                </PageTitle>
              </RequireRole>
            }
          />
          <Route
            path="/training-centre/uploads"
            element={
              <RequireRole role="TRAINING_CENTRE">
                <PageTitle title="Training centre uploads">
                  <BatchImportPage role="TRAINING_CENTRE" />
                </PageTitle>
              </RequireRole>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}

function HomeRedirect() {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return <p className="text-sm text-slate-600">Restoring your session…</p>;
  }
  return <Navigate to={user ? homeForRole(user.role) : "/candidate/certificates"} replace />;
}

function PageTitle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-7">
      <div>
        <p className="mb-2 text-xs font-bold tracking-[0.16em] text-teal-700">
          NAVODAYA SKILLS MISSION
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
          {title}
        </h1>
      </div>
      {children}
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppLayout />
      </AuthProvider>
    </BrowserRouter>
  );
}
