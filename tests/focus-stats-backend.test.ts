import { describe, expect, it } from "vitest";
import { addMonthsYmd } from "../convex/lib/dates";
import {
  aggregateSpentByTask,
  computeDailyTotals,
  computeRangeStats,
  computeTaskProgress,
  getCurrentStreakYmd,
  getSessionsInRangeYmd,
  type FocusSessionLike,
} from "../convex/lib/focusStats";

const sampleSessions: FocusSessionLike[] = [
  { _id: "s1", date: "2026-10-10", time: "09:00", minutes: 25, topic: "Algorithms", taskId: "t1" },
  { _id: "s2", date: "2026-10-10", time: "10:00", minutes: 50, topic: "Databases", taskId: "t2" },
  { _id: "s3", date: "2026-10-10", time: "11:00", minutes: 5, topic: "Break" },
  { _id: "s4", date: "2026-10-09", time: "14:00", minutes: 30, topic: "Algorithms", taskId: "t1" },
  { _id: "s5", date: "2026-10-01", time: "16:00", minutes: 45, topic: "Systems" },
];

describe("convex/lib/dates addMonthsYmd", () => {
  it("handles month clamping across leap and non-leap years", () => {
    expect(addMonthsYmd("2026-08-31", -6)).toBe("2026-02-28");
    expect(addMonthsYmd("2024-08-31", -6)).toBe("2024-02-29");
    expect(addMonthsYmd("2026-01-31", 1)).toBe("2026-02-28");
  });
});

describe("convex/lib/focusStats", () => {
  it("filters sessions by rolling range and excludes breaks", () => {
    const sevenDay = getSessionsInRangeYmd(sampleSessions, "7d", "2026-10-10");
    expect(sevenDay.map((s) => s._id)).toEqual(["s1", "s2", "s4"]);

    const custom = getSessionsInRangeYmd(
      sampleSessions,
      "all",
      "2026-10-10",
      "2026-10-01",
      "2026-10-09",
    );
    expect(custom.map((s) => s._id)).toEqual(["s4", "s5"]);
  });

  it("computes range stats, daily totals, and current streak accurately", () => {
    const sevenDay = getSessionsInRangeYmd(sampleSessions, "7d", "2026-10-10");
    const stats = computeRangeStats(sevenDay);
    expect(stats.totalMinutes).toBe(105);
    expect(stats.sessionCount).toBe(3);
    expect(stats.activeDays).toBe(2);
    expect(stats.bestDay).toEqual({ date: "2026-10-10", minutes: 75 });
    expect(stats.longestStreak).toBe(2);
    expect(stats.topTopic?.name).toBe("Algorithms");

    const { days, maxDayMinutes } = computeDailyTotals(sevenDay);
    expect(maxDayMinutes).toBe(75);
    expect(days.map((d) => d.date)).toEqual(["2026-10-10", "2026-10-09"]);

    expect(getCurrentStreakYmd(sampleSessions, "2026-10-10")).toBe(2);
    expect(getCurrentStreakYmd(sampleSessions, "2026-10-12")).toBe(0);
  });

  it("computes project progress and aggregates spent time per task", () => {
    expect(computeTaskProgress({ category: "other", manualProgress: 50 })).toBeNull();
    expect(computeTaskProgress({ category: "project", manualProgress: 40 })).toBe(40);
    expect(
      computeTaskProgress({
        category: "project",
        manualProgress: 40,
        subTasks: [{ done: true }, { done: false }, { done: true }],
      }),
    ).toBe(67);

    const spent = aggregateSpentByTask(sampleSessions);
    expect(spent.get("t1")).toEqual({ minutes: 55, sessionCount: 2 });
    expect(spent.get("t2")).toEqual({ minutes: 50, sessionCount: 1 });
  });
});
