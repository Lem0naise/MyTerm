import { describe, expect, it } from "vitest";
import { sumTimetableMinutes } from "../src/lib/timetableStatus";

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
