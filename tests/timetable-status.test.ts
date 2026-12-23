import { describe, expect, it } from "vitest";
import {
  durationBetweenTimes,
  formatExamTimeRange,
  sumTimetableMinutes,
} from "../src/lib/timetableStatus";

describe("sumTimetableMinutes", () => {
  it("sums durations for valid HH:MM events where end > start", () => {
    expect(
      sumTimetableMinutes([
        { startTime: "09:00", endTime: "10:30" },
        { startTime: "14:15", endTime: "15:00" },
      ]),
    ).toBe(135);
  });

  it("ignores events without endTime or where end <= start", () => {
    expect(
      sumTimetableMinutes([
        { startTime: "09:00" },
        { startTime: "11:00", endTime: "11:00" },
        { startTime: "13:00", endTime: "12:00" },
        { startTime: "15:00", endTime: "16:00" },
      ]),
    ).toBe(60);
  });

  it("ignores malformed time strings", () => {
    expect(
      sumTimetableMinutes([
        { startTime: "9:00", endTime: "10:00" },
        { startTime: "25:00", endTime: "26:00" },
        { startTime: "10:60", endTime: "11:00" },
        { startTime: "abc", endTime: "12:00" },
        { startTime: "08:00", endTime: "bad" },
        { startTime: " 10:00 ", endTime: " 10:45 " },
      ]),
    ).toBe(45);
  });

  it("returns 0 for an empty list", () => {
    expect(sumTimetableMinutes([])).toBe(0);
  });
});

describe("exam time helpers", () => {
  it("computes duration only for valid end > start HH:MM pairs", () => {
    expect(durationBetweenTimes("09:30", "11:00")).toBe(90);
    expect(durationBetweenTimes("14:00", "16:00")).toBe(120);
    expect(durationBetweenTimes("11:00", "11:00")).toBeNull();
    expect(durationBetweenTimes("12:00", "11:00")).toBeNull();
    expect(durationBetweenTimes("09:00", undefined)).toBeNull();
    expect(durationBetweenTimes(undefined, "11:00")).toBeNull();
  });

  it("formats optional exam start and end times", () => {
    expect(formatExamTimeRange("09:30", "11:00")).toBe("09:30–11:00");
    expect(formatExamTimeRange("09:30", undefined)).toBe("09:30");
    expect(formatExamTimeRange(undefined, "11:00")).toBeNull();
  });
});
