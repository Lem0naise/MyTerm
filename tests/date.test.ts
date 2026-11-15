import { describe, expect, it } from "vitest";
import {
  addDaysLocal,
  addMonthsLocal,
  formatLocalYmd,
  getTodayLocal,
  isYmdLocal,
  startOfWeekLocal,
} from "../src/lib/date";

describe("local date helpers", () => {
  it("formats a local date without UTC shifting", () => {
    expect(formatLocalYmd(new Date(2026, 0, 2))).toBe("2026-01-02");
  });

  it("adds days across month and year boundaries", () => {
    expect(addDaysLocal("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDaysLocal("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysLocal("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("handles leap days", () => {
    expect(addDaysLocal("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysLocal("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("starts the week on Monday", () => {
    expect(startOfWeekLocal("2026-03-12")).toBe("2026-03-09"); // Thursday
    expect(startOfWeekLocal("2026-03-09")).toBe("2026-03-09"); // Monday
    expect(startOfWeekLocal("2026-03-15")).toBe("2026-03-09"); // Sunday
  });

  it("adds calendar months and clamps month-end", () => {
    expect(addMonthsLocal("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonthsLocal("2028-03-31", -1)).toBe("2028-02-29");
    expect(addMonthsLocal("2026-01-15", -6)).toBe("2025-07-15");
    expect(addMonthsLocal("2026-03-12", -6)).toBe("2025-09-12");
    expect(addMonthsLocal("2026-12-31", 2)).toBe("2027-02-28");
  });

  it("validates real local YMD strings", () => {
    expect(isYmdLocal("2026-03-12")).toBe(true);
    expect(isYmdLocal("2026-02-30")).toBe(false);
    expect(isYmdLocal("2026-3-2")).toBe(false);
    expect(isYmdLocal(20260312)).toBe(false);
  });

  it("returns today as a valid YMD", () => {
    expect(getTodayLocal()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
