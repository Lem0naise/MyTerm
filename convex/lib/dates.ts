// Calendar-date helpers for Convex functions.
//
// Timetable data uses local calendar dates (`YYYY-MM-DD`). Convex runs in a
// timezone-independent environment, so all arithmetic here is pure calendar
// maths in UTC — never `toISOString().split("T")[0]` on a local Date, which
// shifts by a day for positive UTC offsets.

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

interface YmdParts {
  year: number;
  month: number; // 1-12
  day: number;
}

export function formatUtcYmd(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(
    d.getUTCMonth() + 1,
  ).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function parseYmd(dateStr: string): YmdParts | null {
  if (!YMD_RE.test(dateStr)) return null;
  const [year, month, day] = dateStr.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return null;
  }
  const ms = Date.UTC(year, month - 1, day, 12);
  const roundTrip = new Date(ms);
  if (
    roundTrip.getUTCFullYear() !== year ||
    roundTrip.getUTCMonth() + 1 !== month ||
    roundTrip.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isYmd(value: unknown): value is string {
  return typeof value === "string" && parseYmd(value) !== null;
}

function ymdMs(dateStr: string): number {
  const parts = parseYmd(dateStr);
  if (!parts) throw new Error(`Invalid date: ${dateStr}`);
  // Noon avoids any DST/midnight edge cases while remaining a calendar date.
  return Date.UTC(parts.year, parts.month - 1, parts.day, 12);
}

export function addDaysYmd(dateStr: string, days: number): string {
  return formatUtcYmd(ymdMs(dateStr) + Math.round(days) * 86_400_000);
}

/** Whole calendar days from `fromYmd` to `toYmd` (`toYmd - fromYmd`). */
export function diffDaysYmd(fromYmd: string, toYmd: string): number {
  return Math.round((ymdMs(toYmd) - ymdMs(fromYmd)) / 86_400_000);
}

/** Pure calendar month arithmetic; the day clamps to the target month's end. */
export function addMonthsYmd(dateStr: string, months: number): string {
  const parts = parseYmd(dateStr);
  if (!parts) throw new Error(`Invalid date: ${dateStr}`);
  const d = new Date(Date.UTC(parts.year, parts.month - 1, 1, 12));
  d.setUTCMonth(d.getUTCMonth() + Math.round(months));
  const lastDay = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12),
  ).getUTCDate();
  d.setUTCDate(Math.min(parts.day, lastDay));
  return formatUtcYmd(d.getTime());
}

/** 0 = Sunday … 6 = Saturday, derived from the calendar date itself. */
export function dayOfWeekYmd(dateStr: string): number {
  return new Date(ymdMs(dateStr)).getUTCDay();
}

/** Inclusive list of dates between two YMD strings, oldest first. */
export function datesBetween(startYmd: string, endYmd: string): string[] {
  const dates: string[] = [];
  if (!isYmd(startYmd) || !isYmd(endYmd) || startYmd > endYmd) return dates;
  let cursor = startYmd;
  // Hard cap keeps a bad input from generating years of tasks.
  for (let i = 0; i < 400 && cursor <= endYmd; i++) {
    dates.push(cursor);
    cursor = addDaysYmd(cursor, 1);
  }
  return dates;
}

export function formatHumanDate(dateStr: string): string {
  const parts = parseYmd(dateStr);
  if (!parts) return dateStr;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12))
    .toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}
