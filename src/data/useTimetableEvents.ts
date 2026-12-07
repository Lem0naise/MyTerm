import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useGuest } from "../hooks/useGuestMode";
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
  const { isGuest } = useGuest();
  const active = enabled && !isGuest;
  const live = useQuery(
    api.timetable.getForDate,
    active ? { date, dayOfWeek } : "skip",
  );
  const cached = useLocalCache<TimetableEvent[]>(
    `timetable:${date}`,
    live as TimetableEvent[] | null | undefined,
  );
  return {
    events: active ? (cached as TimetableEvent[] | null | undefined) : [],
    loading: active && cached === undefined,
  };
}

/** Timetable event summary list for linking tasks to classes (skips in guest mode). */
export function useTimetableList(): {
  _id: string;
  title: string;
  moduleName?: string;
}[] {
  const { isGuest } = useGuest();
  const live = useQuery(api.timetable.list, isGuest ? "skip" : {});
  if (isGuest) return [];
  return (live ?? []) as { _id: string; title: string; moduleName?: string }[];
}
