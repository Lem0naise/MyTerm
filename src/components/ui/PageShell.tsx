import type { ReactNode } from "react";
import { cx } from "../../lib/cx";

export function PageShell({
  children,
  width = "list",
  className,
}: {
  children: ReactNode;
  width?: "sm" | "md" | "list" | "wide";
  className?: string;
}) {
  const widthClass =
    width === "sm"
      ? "max-w-xl"
      : width === "md"
        ? "max-w-3xl"
        : width === "wide"
          ? "max-w-[90rem]"
          : "max-w-5xl";
  return (
    <div
      className={cx(
        "mx-auto w-full p-3 pb-24 sm:pb-8",
        widthClass,
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <h1 className="font-hand text-4xl leading-tight text-stone-700">{title}</h1>
        {subtitle && (
          <p className="mt-0.5 text-xs font-medium text-stone-400">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
