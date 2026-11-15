import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

export function Spinner({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cx("flex items-center justify-center p-6", className)}
    >
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-rose-400 border-t-transparent" />
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  message?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center justify-center px-4 py-10 text-center",
        className,
      )}
    >
      {icon && <div className="mb-3 opacity-60">{icon}</div>}
      <p className="text-sm font-bold text-stone-500">{title}</p>
      {message && (
        <p className="mt-1 max-w-[240px] text-xs font-medium leading-relaxed text-stone-400">
          {message}
        </p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "rose" | "lavender" | "mint" | "amber";
  className?: string;
}) {
  const tones = {
    neutral: "bg-cream-200 text-stone-500",
    rose: "bg-rose-100 text-rose-600",
    lavender: "bg-lavender-100 text-lavender-600",
    mint: "bg-mint-100 text-mint-600",
    amber: "bg-amber-100 text-amber-700",
  } as const;
  return (
    <span
      className={cx(
        "flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SectionTitle({
  children,
  right,
}: {
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <h3 className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
        {children}
      </h3>
      {right}
    </div>
  );
}

export function Card({
  children,
  className,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "aside";
}) {
  return (
    <Tag
      className={cx(
        "rounded-2xl border border-cream-200 bg-white p-4 shadow-sm",
        className,
      )}
    >
      {children}
    </Tag>
  );
}
