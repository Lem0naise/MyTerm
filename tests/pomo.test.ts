import { describe, expect, it } from "vitest";
import {
  getStatistics,
  getTodayTotal,
  getTotalsByDate,
  normalizeSettings,
  type PomoSession,
} from "../src/lib/pomo";

function session(overrides: Partial<PomoSession> & { _id: string; date: string }): PomoSession {
  return {
    time: "10:00",
    minutes: 25,
    topic: "Maths",
    ...overrides,
  };
}

describe("focus statistics", () => {
  it("defaults and clamps settings", () => {
    expect(normalizeSettings(undefined)).toEqual({
      work: 25,
      shortBreak: 5,
      longBreak: 20,
      dailyGoal: 120,
    });
    expect(
      normalizeSettings({
        work: 0,
        shortBreak: 999,
        longBreak: -1,
        dailyGoal: "180",
      }),
    ).toEqual({ work: 1, shortBreak: 60, longBreak: 1, dailyGoal: 180 });
  });

  it("calculates calendar week and month totals", () => {
    const sessions = [
      session({ _id: "a", date: "2026-03-09", minutes: 30 }), // Monday this week
      session({ _id: "b", date: "2026-03-01", minutes: 50 }), // earlier month
      session({ _id: "c", date: "2026-02-28", minutes: 70 }), // previous month
      session({ _id: "d", date: "2026-03-12", minutes: 20 }),
    ];
    const stats = getStatistics(sessions, "2026-03-12");
    expect(stats.total).toBe(170);
    expect(stats.thisWeek).toBe(50); // 09 Mar + 12 Mar
    expect(stats.thisMonth).toBe(100); // 01 Mar + 09 Mar + 12 Mar
    expect(stats.bestDay).toEqual({ date: "2026-02-28", minutes: 70 });
    expect(stats.topTopic).toEqual({ name: "Maths", minutes: 170 });
  });

  it("counts a streak ending today or yesterday", () => {
    const endingToday = getStatistics(
      [
        session({ _id: "a", date: "2026-03-12" }),
        session({ _id: "b", date: "2026-03-11" }),
        session({ _id: "c", date: "2026-03-10" }),
      ],
      "2026-03-12",
    );
    expect(endingToday.currentStreak).toBe(3);

    const endingYesterday = getStatistics(
      [
        session({ _id: "a", date: "2026-03-11" }),
        session({ _id: "b", date: "2026-03-10" }),
      ],
      "2026-03-12",
    );
    expect(endingYesterday.currentStreak).toBe(2);

    const stale = getStatistics(
      [session({ _id: "a", date: "2026-03-09" })],
      "2026-03-12",
    );
    expect(stale.currentStreak).toBe(0);
  });

  it("counts today's work only and ignores break sentinel sessions", () => {
    const sessions = [
      session({ _id: "a", date: "2026-03-12", minutes: 30 }),
      session({ _id: "b", date: "2026-03-12", minutes: 15, topic: "Break" }),
      session({ _id: "c", date: "2026-03-11", minutes: 60 }),
    ];
    expect(getTodayTotal(sessions, "2026-03-12")).toBe(30);
  });

  it("fills date ranges with local calendar dates", () => {
    const totals = getTotalsByDate([
      session({ _id: "a", date: "2026-02-28", minutes: 10 }),
      session({ _id: "b", date: "2026-03-02", minutes: 20, topic: "Web" }),
    ]);
    expect(totals.map((day) => day.date)).toEqual([
      "2026-02-28",
      "2026-03-01",
      "2026-03-02",
    ]);
    expect(totals[1].topics).toEqual({});
    expect(totals[2].topics).toEqual({ Web: 20 });
  });
});
