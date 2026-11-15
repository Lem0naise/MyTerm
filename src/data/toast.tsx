import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  ToastContext,
  type ToastMessage,
  type ToastTone,
} from "./toastContext";

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const seq = useRef(0);

  const push = useCallback((text: string, tone: ToastTone = "success") => {
    const id = ++seq.current;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 3500);
  }, []);

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed bottom-24 left-1/2 z-[90] flex w-[min(24rem,calc(100%-2rem))] -translate-x-1/2 flex-col items-center gap-2 sm:bottom-6">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={`toast-enter pointer-events-auto flex w-full items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold shadow-lg ${
              toast.tone === "success"
                ? "border-mint-200 bg-mint-50 text-mint-600"
                : toast.tone === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-600"
                  : "border-cream-200 bg-white text-stone-600"
            }`}
          >
            {toast.tone === "success" && <CheckIcon />}
            {toast.tone === "error" && <AlertIcon />}
            <span className="min-w-0 flex-1">{toast.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function CheckIcon() {
  return (
    <svg className="h-4 w-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg className="h-4 w-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
    </svg>
  );
}
