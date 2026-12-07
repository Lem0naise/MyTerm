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
import {
  disambiguateUids,
  hasValidIcsSchedule,
  pairIcsEvents,
  type IncomingIcsEvent,
  type StoredIcsEvent,
} from "../convex/lib/ics";
import {
  assertSafePatterns,
  isSafeModulePattern,
  matchesPattern,
} from "../convex/lib/patterns";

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

  it("ignores recurring events with no start date", () => {
    // Such an event cannot be rendered on the timetable, so it must not create
    // catch-up tasks either.
    const dates = pastOccurrenceDates(
      { title: "Maths", isRecurring: true, dayOfWeek: 4 },
      "2026-03-12",
      14,
    );
    expect(dates).toEqual([]);
  });
});

describe("module pattern safety", () => {
  it("accepts normal title patterns", () => {
    expect(isSafeModulePattern("HOC")).toBe(true);
    expect(isSafeModulePattern("(HOC|MLT)")).toBe(true);
    expect(isSafeModulePattern("Web.*Cloud")).toBe(true);
  });

  it("rejects catastrophic and oversized patterns", () => {
    expect(isSafeModulePattern("(a+)+")).toBe(false);
    expect(isSafeModulePattern("(a*)*")).toBe(false);
    expect(isSafeModulePattern("(a|aa)+")).toBe(false);
    expect(isSafeModulePattern("x".repeat(201))).toBe(false);
    expect(isSafeModulePattern("")).toBe(false);
    expect(isSafeModulePattern(42)).toBe(false);
  });

  it("matches case-insensitively and never runs unsafe patterns", () => {
    expect(matchesPattern("hoc", "HOC Lecture")).toBe(true);
    expect(matchesPattern("(a+)+", "aaaa")).toBe(false);
    expect(matchesPattern("(", "anything")).toBe(false);
  });
});

describe("ics import identity", () => {
  const weekly: IncomingIcsEvent = {
    uid: "u1",
    title: "HOC Lecture",
    startTime: "09:00",
    endTime: "10:00",
    isRecurring: true,
    dayOfWeek: 2,
    recurrenceStart: "2026-01-01",
  };
  const moved: IncomingIcsEvent = {
    uid: "u2",
    title: "HOC Lecture",
    startTime: "09:00",
    endTime: "10:00",
    isRecurring: false,
    specificDate: "2026-03-10",
  };

  it("rejects schedules the timetable cannot render", () => {
    expect(hasValidIcsSchedule(weekly)).toBe(true);
    expect(hasValidIcsSchedule({ ...weekly, recurrenceStart: undefined })).toBe(
      false,
    );
    expect(hasValidIcsSchedule({ ...weekly, dayOfWeek: 9 })).toBe(false);
    expect(hasValidIcsSchedule({ ...weekly, startTime: "9:00" })).toBe(false);
    expect(hasValidIcsSchedule({ ...weekly, endTime: "25:00" })).toBe(false);
    expect(hasValidIcsSchedule(moved)).toBe(true);
    expect(hasValidIcsSchedule({ ...moved, specificDate: undefined })).toBe(
      false,
    );
  });

  it("gives repeated UIDs a stable per-file suffix", () => {
    const events = [
      { uid: "a" },
      { uid: "a" },
      { uid: "b" },
      { uid: "a" },
    ];
    disambiguateUids(events);
    expect(events.map((event) => event.uid)).toEqual([
      "a",
      "a#dup2",
      "b",
      "a#dup3",
    ]);
  });

  it("never pairs two incoming events with the same existing row", () => {
    const existing: StoredIcsEvent[] = [
      { _id: "row-1", icalUid: "u1", ...weekly },
      { _id: "row-2", icalUid: "u2", ...moved },
    ];
    // Both carry the same UID (a feed with recurrence overrides).
    const pairs = pairIcsEvents(existing, [
      { ...weekly, uid: "u1" },
      { ...moved, uid: "u1" },
    ]);
    expect(pairs.map((row) => row?._id)).toEqual(["row-1", "row-2"]);
  });

  it("falls back to the schedule signature for UID-less feeds", () => {
    const existing: StoredIcsEvent[] = [
      { _id: "row-1", ...moved, uid: undefined, specificDate: "2026-03-10" },
    ];
    const pairs = pairIcsEvents(existing, [
      { ...moved, uid: "brand-new-uid" },
    ]);
    expect(pairs[0]?._id).toBe("row-1");
  });

  it("leaves unmatched events without a row to patch", () => {
    const existing: StoredIcsEvent[] = [
      { _id: "row-1", icalUid: "old", ...weekly },
    ];
    const pairs = pairIcsEvents(existing, [moved]);
    expect(pairs[0]).toBeUndefined();
  });
});

describe("hardened module regex guards", () => {
  it("rejects nested-group ReDoS, polynomial quantifiers, and invalid syntax", () => {
    expect(isSafeModulePattern("((a+))+")).toBe(false);
    expect(isSafeModulePattern("((a|aa))+")).toBe(false);
    expect(isSafeModulePattern("a+a+a+a+b")).toBe(false);
    expect(isSafeModulePattern("COMP\\d+")).toBe(true);
    expect(matchesPattern("COMP\\d+", "COMP101 Lecture")).toBe(true);
    expect(() => assertSafePatterns(["[unclosed"])).toThrow(/valid regular expression/);
    expect(() => assertSafePatterns(["((a+))+"])).toThrow(/too complex/);
  });
});
