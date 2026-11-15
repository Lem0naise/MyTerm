import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useLocalCache } from "../hooks/useLocalCache";
import type { TimetableEvent } from "../lib/types";

export interface TimetableQuery {
  events: TimetableEvent[] | null | undefined;
  loading: boolean;
}

/** Cached timetable events for one date (used by Schedule, Home and week grid). */
export function useTimetableForDate(
  date: string,
  dayOfWeek: number,
  enabled = true,
): TimetableQuery {
  const live = useQuery(
    api.timetable.getForDate,
    enabled ? { date, dayOfWeek } : "skip",
  );
  const cached = useLocalCache<TimetableEvent[]>(
    `timetable:${date}`,
    live as TimetableEvent[] | null | undefined,
  );
  return {
    events: cached as TimetableEvent[] | null | undefined,
    loading: enabled && live === undefined,
  };
}
