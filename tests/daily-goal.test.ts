import { describe, expect, it } from "vitest";
import { addDaysLocal } from "../src/lib/date";
import {
  DEFAULT_PREFERENCES,
  getDailyGoal,
  normalizeDailyGoals,
  normalizePreferences,
  withDailyGoal,
} from "../src/lib/preferences";

describe("per-day focus goals", () => {
  it("starts at zero and only changes the selected date", () => {
    expect(getDailyGoal(DEFAULT_PREFERENCES, "2026-03-12")).toBe(0);
    const withGoal = withDailyGoal(DEFAULT_PREFERENCES, "2026-03-12", 90);
    expect(getDailyGoal(withGoal, "2026-03-12")).toBe(90);
    expect(getDailyGoal(withGoal, "2026-03-13")).toBe(0);
    expect(DEFAULT_PREFERENCES.dailyGoals).toEqual({});
  });

  it("clears a goal when set to zero or a non-positive value", () => {
    const withGoal = withDailyGoal(DEFAULT_PREFERENCES, "2026-03-12", 60);
    expect(getDailyGoal(withDailyGoal(withGoal, "2026-03-12", 0), "2026-03-12")).toBe(0);
    expect(getDailyGoal(withDailyGoal(withGoal, "2026-03-12", -5), "2026-03-12")).toBe(0);
  });

  it("clamps values and ignores invalid dates", () => {
    const high = withDailyGoal(DEFAULT_PREFERENCES, "2026-03-12", 5000);
    expect(getDailyGoal(high, "2026-03-12")).toBe(1440);
    expect(withDailyGoal(DEFAULT_PREFERENCES, "not-a-date", 60)).toEqual(
      DEFAULT_PREFERENCES,
    );
  });

  it("normalizes legacy/partial goal maps", () => {
    expect(
      normalizeDailyGoals({
        "2026-03-12": 30,
        "2026-03-13": "45",
        "2026-03-14": 0,
        "bad": 60,
        "2026-02-30": 60,
      }),
    ).toEqual({ "2026-03-12": 30, "2026-03-13": 45 });
  });

  it("keeps only the newest 400 goals", () => {
    const goals: Record<string, number> = {};
    for (let i = 0; i < 405; i++) {
      goals[addDaysLocal("2025-01-01", i)] = 30;
    }
    const normalized = normalizeDailyGoals(goals);
    expect(Object.keys(normalized)).toHaveLength(400);
    expect(normalized["2025-01-01"]).toBeUndefined();
    expect(normalized[addDaysLocal("2025-01-01", 404)]).toBe(30);
  });

  it("drops the old global daily goal during preference migration", () => {
    const normalized = normalizePreferences(
      { pomo: { work: 30, dailyGoal: 180 } },
      {},
    );
    expect(normalized.pomo).toEqual({ work: 30, shortBreak: 5, longBreak: 20 });
    expect(normalized.dailyGoals).toEqual({});
    expect(normalized.autoFillPlannedToMyDay).toBe(true);
    expect(normalized.blockedRanges).toEqual([]);
  });

  it("normalizes planning fields inside preferences", () => {
    const normalized = normalizePreferences({
      defaultDailyBudgetMinutes: 120.4,
      autoFillPlannedToMyDay: false,
      blockedRanges: [
        { id: "r2", startDate: "2026-04-10", endDate: "2026-04-12", label: "Break" },
        { id: "bad", startDate: "2026-04-12", endDate: "2026-04-10", label: "Inverted" },
        { id: "r1", startDate: "2026-04-01", endDate: "2026-04-03", label: "  Holiday  " },
      ],
    });
    expect(normalized.defaultDailyBudgetMinutes).toBe(120);
    expect(normalized.autoFillPlannedToMyDay).toBe(false);
    expect(normalized.blockedRanges).toEqual([
      { id: "r1", startDate: "2026-04-01", endDate: "2026-04-03", label: "Holiday" },
      { id: "r2", startDate: "2026-04-10", endDate: "2026-04-12", label: "Break" },
    ]);
  });
});
