import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../../lib/cx";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "danger"
  | "mint"
  | "amber";

export type ButtonSize = "sm" | "md" | "lg";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary:
    "bg-rose-400 text-white shadow-sm hover:bg-rose-500 disabled:bg-stone-200 disabled:text-stone-400",
  secondary:
    "bg-white text-stone-600 border border-cream-200 hover:border-stone-300 hover:bg-cream-50 disabled:opacity-50 disabled:hover:border-cream-200 disabled:hover:bg-white",
  ghost:
    "bg-transparent text-stone-500 hover:bg-cream-100 hover:text-stone-700 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-stone-500",
  danger:
    "bg-rose-50 text-rose-500 border border-rose-200 hover:bg-rose-100 disabled:opacity-45 disabled:hover:bg-rose-50",
  mint: "bg-mint-500 text-white shadow-sm hover:bg-mint-600 disabled:bg-stone-200",
  amber: "bg-amber-400 text-white shadow-sm hover:bg-amber-500 disabled:bg-stone-200",
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: "px-2.5 py-1.5 text-[10px] rounded-lg gap-1",
  md: "px-3.5 py-2 text-xs rounded-xl gap-1.5",
  lg: "px-5 py-2.5 text-sm rounded-xl gap-2",
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  type = "button",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex items-center justify-center font-bold transition-colors disabled:cursor-not-allowed",
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        "inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-cream-100 hover:text-stone-700",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
