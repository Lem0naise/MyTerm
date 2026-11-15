import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "../../lib/cx";
import { IconButton } from "./Button";

const SIZE_CLASS = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-[min(56rem,92vw)]",
} as const;

/**
 * Accessible modal shell: backdrop/Escape close, body scroll lock, focus moved
 * into the dialog, mobile bottom sheet.
 */
export function Modal({
  onClose,
  title,
  children,
  footer,
  size = "md",
  labelledBy,
}: {
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: keyof typeof SIZE_CLASS;
  labelledBy?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const autoTitleId = useId();
  const titleId = labelledBy ?? `modal-title-${autoTitleId}`;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="focus-modal-backdrop absolute inset-0 bg-stone-900/40 backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cx(
          "focus-modal-in relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-cream-200 bg-cream shadow-2xl outline-none sm:h-auto sm:max-h-[85vh] sm:rounded-3xl",
          SIZE_CLASS[size],
        )}
      >
        {(title || footer) && (
          <div className="flex flex-shrink-0 items-center justify-between gap-2 border-b border-cream-100 px-5 py-3.5">
            {title ? (
              <h2
                id={titleId}
                className="font-hand text-2xl text-stone-700"
              >
                {title}
              </h2>
            ) : (
              <span />
            )}
            <IconButton label="Close" onClick={onClose}>
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </IconButton>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
          {children}
        </div>
        {footer && (
          <div className="flex flex-shrink-0 items-center justify-end gap-2 border-t border-cream-100 bg-cream px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl bg-cream-100 px-4 py-2 text-xs font-bold text-stone-500 transition-colors hover:bg-cream-200"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={cx(
              "rounded-xl px-4 py-2 text-xs font-bold text-white transition-colors",
              danger
                ? "bg-rose-500 hover:bg-rose-600"
                : "bg-rose-400 hover:bg-rose-500",
            )}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-stone-600">{message}</p>
    </Modal>
  );
}
