import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cx } from "../../lib/cx";
import { ChevronDownIcon } from "../icons";

export const inputClassName =
  "w-full rounded-xl border border-cream-200 bg-white px-3 py-2 text-sm font-semibold text-stone-700 placeholder-stone-300 transition-all focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-300";

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("block", className)}>
      <span className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
          {label}
        </span>
        {hint && <span className="text-[10px] font-bold text-stone-400">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function TextInput({
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(inputClassName, className)} {...rest} />;
}

export function TextArea({
  className,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(inputClassName, "resize-none font-medium", className)}
      {...rest}
    />
  );
}

export function Select({
  className,
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select
        className={cx(inputClassName, "appearance-none pr-8", className)}
        {...rest}
      >
        {children}
      </select>
      <ChevronDownIcon className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
    </div>
  );
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  tone = "neutral",
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  tone?: "neutral" | "rose" | "lavender";
  label?: string;
}) {
  const activeClass =
    tone === "rose"
      ? "bg-rose-400 text-white shadow-sm"
      : tone === "lavender"
        ? "bg-lavender-500 text-white shadow-sm"
        : "bg-white text-stone-700 shadow-sm";
  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-fit rounded-lg bg-cream-100 p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cx(
            "rounded-md px-3 py-1 text-xs font-bold transition-all",
            value === option.value
              ? activeClass
              : "text-stone-400 hover:text-stone-600",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
