// Pure helpers for the lecture → catch-up todo flow.
//
// Kept free of Convex context so the date-window logic can be unit tested
// directly (see tests/backend-lib.test.ts).

import { addDaysYmd, dayOfWeekYmd, formatHumanDate } from "./dates";

export const DEFAULT_LOOKBACK_DAYS = 14;
export const MAX_LOOKBACK_DAYS = 60;

export interface CatchupEventLike {
  title: string;
  description?: string;
  isRecurring: boolean;
  dayOfWeek?: number;
  recurrenceStart?: string;
  recurrenceEnd?: string;
  specificDate?: string;
}

export function normalizeLookbackDays(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_LOOKBACK_DAYS;
  return Math.min(MAX_LOOKBACK_DAYS, Math.max(1, Math.round(value)));
}

export function ordinalSuffix(n: number): string {
  const suffixes = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]);
}

/**
 * Catch-up todos are named after their module and lecture date, e.g.
 * "Web and Cloud Lecture 16th Oct". Falls back to the raw event title when the
 * event has no module assigned.
 */
export function catchupTitle(
  moduleName: string | undefined,
  date: string,
  fallbackTitle: string,
): string {
  if (!moduleName) return fallbackTitle;
  const day = Number(date.slice(8, 10));
  const month = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    month: "short",
    timeZone: "UTC",
  });
  return `${moduleName} Lecture ${ordinalSuffix(day)} ${month}`;
}

export function catchupDescription(
  date: string,
  eventDescription?: string,
): string {
  const intro = `Missed lecture · ${formatHumanDate(date)}`;
  return eventDescription ? `${intro}\n${eventDescription}` : intro;
}

/** Dates this event occurred in the lookback window, before `today`, oldest first. */
export function pastOccurrenceDates(
  event: CatchupEventLike,
  today: string,
  lookbackDays: number = DEFAULT_LOOKBACK_DAYS,
): string[] {
  const days = normalizeLookbackDays(lookbackDays);
  const windowStart = addDaysYmd(today, -days);
  const dates: string[] = [];

  if (event.isRecurring) {
    // Without a start date the series has no known extension; the timetable
    // view cannot render such an event either, so never generate tasks for it.
    if (event.dayOfWeek === undefined || !event.recurrenceStart) return dates;
    for (let offset = days; offset >= 1; offset--) {
      const date = addDaysYmd(today, -offset);
      if (dayOfWeekYmd(date) !== event.dayOfWeek) continue;
      if (event.recurrenceStart && event.recurrenceStart > date) continue;
      if (event.recurrenceEnd && event.recurrenceEnd < date) continue;
      dates.push(date);
    }
    return dates;
  }

  if (!event.specificDate) return dates;
  if (event.specificDate >= today) return dates;
  if (event.specificDate < windowStart) return dates;
  return [event.specificDate];
}

/** Only unresolved occurrences are auto-converted. */
export function isCatchupCandidate(status: string | undefined): boolean {
  return status === undefined || status === "pending";
}
