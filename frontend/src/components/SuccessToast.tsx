import { useEffect, type Dispatch, type SetStateAction } from "react";

export function SuccessToast({
  message,
  setMessage,
}: {
  message: string;
  setMessage: Dispatch<SetStateAction<string>>;
}) {
  useEffect(() => {
    if (!message) {
      return;
    }

    const timeoutId = window.setTimeout(() => setMessage(""), 6000);
    return () => window.clearTimeout(timeoutId);
  }, [message, setMessage]);

  if (!message) {
    return null;
  }

  return (
    <div
      aria-atomic="true"
      aria-live="polite"
      className="fixed right-4 top-24 z-50 flex w-[calc(100%-2rem)] max-w-md items-start gap-3 rounded-xl border border-teal-200 bg-white p-4 text-sm text-teal-950 shadow-xl"
      role="status"
    >
      <span
        aria-hidden="true"
        className="grid size-6 shrink-0 place-items-center rounded-full bg-teal-100 font-bold text-teal-800"
      >
        ✓
      </span>
      <p className="mb-0 flex-1 pt-0.5">{message}</p>
      <button
        aria-label="Dismiss success message"
        className="rounded px-1 text-lg leading-5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        onClick={() => setMessage("")}
        type="button"
      >
        ×
      </button>
    </div>
  );
}
