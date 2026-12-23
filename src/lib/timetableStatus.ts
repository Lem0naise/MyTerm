import type { OccurrenceStatus } from "./types";

export interface StatusMeta {
  label: string;
  description: string;
  color: string;
  bg: string;
  dot: string;
}

export const STATUS_META: Record<OccurrenceStatus, StatusMeta> = {
  done: {
    label: "Done",
    description: "Attended",
    color: "text-mint-600",
    bg: "bg-mint-100",
    dot: "bg-mint-400",
  },
  todo: {
    label: "Added",
    description: "Catch-up task exists",
    color: "text-amber-700",
    bg: "bg-amber-100",
    dot: "bg-amber-400",
  },
  pending: {
    label: "Pending",
    description: "Not marked yet",
    color: "text-stone-500",
    bg: "bg-stone-100",
    dot: "bg-stone-300",
  },
  skipped: {
    label: "Skipped",
    description: "Intentionally not catching up",
    color: "text-stone-500",
    bg: "bg-stone-100",
    dot: "bg-stone-300",
  },
};

export function isResolved(status: OccurrenceStatus): boolean {
  return status === "done" || status === "skipped";
}

export type EventTimeState = "past" | "active" | "upcoming";

/** Temporal state for a single event on a given date. */
export function eventTimeState(
  startTime: string,
  endTime: string | undefined,
  isToday: boolean,
  currentTime: string,
  isPastDate = false,
): EventTimeState {
  if (isPastDate) return "past";
  if (!isToday) return "upcoming";
  if (endTime) {
    if (startTime <= currentTime && endTime > currentTime) return "active";
    return currentTime >= endTime ? "past" : "upcoming";
  }
  return startTime <= currentTime ? "past" : "upcoming";
}

const HHMM_RE = /^(\d{2}):(\d{2})$/;

function parseMinutesOfDay(time: string): number | null {
  const match = HHMM_RE.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Sums scheduled durations (in minutes) for events with valid HH:MM start/end where end > start. */
export function sumTimetableMinutes(
  events: { startTime: string; endTime?: string }[],
): number {
  let total = 0;
  for (const event of events) {
    if (!event.endTime) continue;
    const start = parseMinutesOfDay(event.startTime);
    const end = parseMinutesOfDay(event.endTime);
    if (start === null || end === null || end <= start) continue;
    total += end - start;
  }
  return total;
}

/** Returns duration in minutes between two valid HH:MM times when end > start. */
export function durationBetweenTimes(
  startTime: string | undefined,
  endTime: string | undefined,
): number | null {
  if (!startTime || !endTime) return null;
  const start = parseMinutesOfDay(startTime);
  const end = parseMinutesOfDay(endTime);
  if (start === null || end === null || end <= start) return null;
  return end - start;
}

/** Formats an optional exam start/end time range for display. */
export function formatExamTimeRange(
  time: string | undefined,
  endTime: string | undefined,
): string | null {
  if (!time) return null;
  return endTime ? `${time}–${endTime}` : time;
}
