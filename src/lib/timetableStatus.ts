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
