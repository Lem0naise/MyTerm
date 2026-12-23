import type { ReactNode } from "react";

type IconProps = { className?: string };

function Svg({
  className = "w-4 h-4",
  children,
  strokeWidth = 2,
  fill = "none",
}: {
  className?: string;
  children: ReactNode;
  strokeWidth?: number;
  fill?: string;
}) {
  return (
    <svg
      className={className}
      fill={fill}
      viewBox="0 0 24 24"
      stroke={fill === "none" ? "currentColor" : undefined}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function PlayIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

export function PauseIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5h4v14H7zM13 5h4v14h-4z" />
    </svg>
  );
}

export function StopIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

export function SunIcon({
  filled,
  className = "w-3.5 h-3.5",
}: IconProps & { filled?: boolean }) {
  return filled ? (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2a1 1 0 011 1v2a1 1 0 11-2 0V3a1 1 0 011-1zm0 15a5 5 0 110-10 5 5 0 010 10zM11 20a1 1 0 112 0v1a1 1 0 11-2 0v-1zM3 11a1 1 0 110 2H2a1 1 0 110-2h1zm19 0a1 1 0 110 2h-1a1 1 0 110-2h1zM5.636 4.222a1 1 0 011.414 0l.707.707A1 1 0 016.343 6.343l-.707-.707a1 1 0 010-1.414zm12.021 12.021a1 1 0 011.414 0l.707.707a1 1 0 01-1.414 1.414l-.707-.707a1 1 0 010-1.414zM18.95 5.636a1 1 0 010-1.414 1 1 0 011.414 0l.707.707a1 1 0 01-1.414 1.414l-.707-.707zM6.343 17.657a1 1 0 010 1.414l-.707.707a1 1 0 01-1.414-1.414l.707-.707a1 1 0 011.414 0z" />
    </svg>
  ) : (
    <Svg className={className} strokeWidth={2}>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 2v2m0 16v2M4.2 4.2l1.4 1.4m12.8 12.8l1.4 1.4M2 12h2m16 0h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" />
    </Svg>
  );
}

export function CheckIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={3}>
      <path d="M5 13l4 4L19 7" />
    </Svg>
  );
}

export function CloseIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      <path d="M6 18L18 6M6 6l12 12" />
    </Svg>
  );
}

export function PlusIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      <path d="M12 4v16m8-8H4" />
    </Svg>
  );
}

export function EditIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.2}>
      <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
    </Svg>
  );
}

export function TrashIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.2}>
      <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </Svg>
  );
}

export function ClockIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Svg>
  );
}

export function GripIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      <path d="M4 8h16M4 16h16" />
    </Svg>
  );
}

export function MoreVerticalIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="5" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="12" cy="19" r="1.75" />
    </svg>
  );
}

export function CaretIcon({
  open,
  className = "w-3 h-3",
}: IconProps & { open: boolean }) {
  return (
    <Svg
      className={`${className} flex-shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
      strokeWidth={2.5}
    >
      <path d="M9 5l7 7-7 7" />
    </Svg>
  );
}

export function ChevronLeftIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      <path d="M15 19l-7-7 7-7" />
    </Svg>
  );
}

export function ChevronRightIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      <path d="M9 5l7 7-7 7" />
    </Svg>
  );
}

export function ChevronDownIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      <path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

export function StarIcon({
  filled,
  className = "w-3.5 h-3.5",
}: IconProps & { filled?: boolean }) {
  return (
    <svg
      className={className}
      fill={filled ? "currentColor" : "none"}
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

export function CalendarIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
    </Svg>
  );
}

export function AcademicCapIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={1.75}>
      <path d="M12 3L2 8l10 5 10-5-10-5z" />
      <path d="M6 10.5V16c0 1.66 2.69 3 6 3s6-1.34 6-3v-5.5" />
      <path d="M22 8v6" />
    </Svg>
  );
}

export function SearchIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.2}>
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.35-4.35" />
    </Svg>
  );
}

export function BookmarkIcon({
  filled,
  className = "w-4 h-4",
}: IconProps & { filled?: boolean }) {
  return (
    <svg className={className} fill={filled ? "currentColor" : "none"} viewBox="0 0 24 24" stroke={filled ? undefined : "currentColor"} strokeWidth={2.5} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
    </svg>
  );
}

export function AlertIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.2}>
      <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
    </Svg>
  );
}

export function RotateIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.5}>
      <path d="M4 4v6h6M20 20v-6h-6" />
      <path d="M20 10a8 8 0 00-14.4-4.8M4 14a8 8 0 0014.4 4.8" />
    </Svg>
  );
}

export function ExternalLinkIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={2.2}>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4" />
    </Svg>
  );
}

export function HomeIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={1.75}>
      <path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </Svg>
  );
}

export function ListIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={1.75}>
      <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
    </Svg>
  );
}

export function TimerIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={1.75}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4l3 3" />
    </Svg>
  );
}

export function SettingsIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <Svg className={className} strokeWidth={1.75}>
      <path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
      <circle cx="12" cy="12" r="3" />
    </Svg>
  );
}
