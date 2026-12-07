import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertIcon, CheckIcon, CloseIcon } from "../components/icons";
import {
  ToastContext,
  type ToastMessage,
  type ToastTone,
} from "./toastContext";

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const seq = useRef(0);
  const timers = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (text: string, tone: ToastTone = "success") => {
      const id = ++seq.current;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      const timer = window.setTimeout(() => {
        timers.current.delete(id);
        setToasts((prev) => prev.filter((toast) => toast.id !== id));
      }, 3500);
      timers.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) window.clearTimeout(timer);
      map.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-24 left-1/2 z-[90] flex w-[min(24rem,calc(100%-2rem))] -translate-x-1/2 flex-col items-center gap-2 sm:bottom-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className={`toast-enter pointer-events-auto flex w-full items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold shadow-lg ${
              toast.tone === "success"
                ? "border-mint-200 bg-mint-50 text-mint-600"
                : toast.tone === "error"
                  ? "border-rose-200 bg-rose-50 text-rose-600"
                  : "border-cream-200 bg-white text-stone-600"
            }`}
          >
            {toast.tone === "success" && <CheckIcon className="h-4 w-4 flex-shrink-0" />}
            {toast.tone === "error" && <AlertIcon className="h-4 w-4 flex-shrink-0" />}
            <span className="min-w-0 flex-1">{toast.text}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="rounded p-0.5 opacity-60 transition-opacity hover:opacity-100"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
