import { describe, expect, it } from "vitest";
import {
  addDaysYmd,
  datesBetween,
  dayOfWeekYmd,
  formatHumanDate,
  isYmd,
  parseYmd,
} from "../convex/lib/dates";
import {
  catchupDescription,
  catchupTitle,
  isCatchupCandidate,
  normalizeLookbackDays,
  pastOccurrenceDates,
} from "../convex/lib/catchup";

describe("convex calendar helpers", () => {
  it("round-trips calendar dates without timezone shifts", () => {
    expect(isYmd("2026-02-28")).toBe(true);
    expect(isYmd("2026-02-30")).toBe(false);
    expect(isYmd("2026-2-3")).toBe(false);
    expect(parseYmd("2026-02-28")).toEqual({ year: 2026, month: 2, day: 28 });
    expect(addDaysYmd("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDaysYmd("2026-01-01", -1)).toBe("2025-12-31");
    expect(dayOfWeekYmd("2026-03-12")).toBe(4); // Thursday
    expect(datesBetween("2026-03-09", "2026-03-11")).toEqual([
      "2026-03-09",
      "2026-03-10",
      "2026-03-11",
    ]);
    expect(formatHumanDate("2026-03-12")).toBe("Thu 12 Mar");
  });

  it("clamps lookback days", () => {
    expect(normalizeLookbackDays(undefined)).toBe(14);
    expect(normalizeLookbackDays(0)).toBe(1);
    expect(normalizeLookbackDays(999)).toBe(60);
    expect(normalizeLookbackDays(7.6)).toBe(8);
  });
});

describe("catch-up task helpers", () => {
  it("names catch-ups after the module and lecture date", () => {
    expect(catchupTitle("Web & Cloud", "2026-10-16", "Lecture")).toBe(
      "Web & Cloud Lecture 16th Oct",
    );
    expect(catchupTitle(undefined, "2026-10-16", "Lecture")).toBe("Lecture");
    expect(catchupDescription("2026-10-16", "Slides")).toBe(
      "Missed lecture · Fri 16 Oct\nSlides",
    );
  });

  it("only treats unresolved occurrences as candidates", () => {
    expect(isCatchupCandidate(undefined)).toBe(true);
    expect(isCatchupCandidate("pending")).toBe(true);
    expect(isCatchupCandidate("todo")).toBe(false);
    expect(isCatchupCandidate("done")).toBe(false);
    expect(isCatchupCandidate("skipped")).toBe(false);
  });

  it("finds past weekly occurrences inside the window", () => {
    const dates = pastOccurrenceDates(
      {
        title: "Maths",
        isRecurring: true,
        dayOfWeek: 4, // Thursday
        recurrenceStart: "2026-01-01",
      },
      "2026-03-12",
      14,
    );
    expect(dates).toEqual(["2026-02-26", "2026-03-05"]);
  });

  it("respects recurrence bounds", () => {
    const dates = pastOccurrenceDates(
      {
        title: "Maths",
        isRecurring: true,
        dayOfWeek: 4,
        recurrenceStart: "2026-03-01",
        recurrenceEnd: "2026-03-06",
      },
      "2026-03-12",
      14,
    );
    expect(dates).toEqual(["2026-03-05"]);
  });

  it("includes past one-off events only", () => {
    const event = { title: "Guest lecture", isRecurring: false, specificDate: "2026-03-10" };
    expect(pastOccurrenceDates(event, "2026-03-12", 14)).toEqual(["2026-03-10"]);
    expect(pastOccurrenceDates(event, "2026-03-09", 14)).toEqual([]);
    expect(
      pastOccurrenceDates({ ...event, specificDate: "2026-01-01" }, "2026-03-12", 14),
    ).toEqual([]);
  });
});
