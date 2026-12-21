import { describe, expect, it } from "vitest";
import { formatClock } from "../src/lib/duration";
import { PomoTimer } from "../src/components/pomo/PomoTimer";
import {
  aggregateTaskSpent,
  getCurrentStreak,
  getDailyTotals,
  getRangeLabel,
  getRangeStart,
  getRangeStats,
  getSessionsInRange,
  getTodayTotal,
  normalizeSettings,
  normalizeStatsRange,
  type PomoSession,
} from "../src/lib/pomo";

const TODAY = "2026-03-12";

function session(
  overrides: Partial<PomoSession> & { _id: string; date: string },
): PomoSession {
  return {
    time: "10:00",
    minutes: 25,
    topic: "Maths",
    ...overrides,
  };
}

const rangeSessions: PomoSession[] = [
  session({ _id: "m1", date: "2026-03-09", minutes: 60, topic: "Maths" }),
  session({ _id: "m2", date: "2026-03-09", minutes: 30, topic: "Web" }),
  session({ _id: "t1", date: "2026-03-10", minutes: 20, topic: "Maths" }),
  session({ _id: "w1", date: "2026-03-11", minutes: 40, topic: "Web" }),
  session({ _id: "w2", date: "2026-03-11", minutes: 10, topic: "Maths" }),
  session({ _id: "th1", date: "2026-03-12", minutes: 30, topic: "Work" }),
];

describe("focus settings", () => {
  it("defaults and clamps session lengths", () => {
    expect(normalizeSettings(undefined)).toEqual({
      work: 25,
      shortBreak: 5,
      longBreak: 20,
    });
    expect(
      normalizeSettings({ work: 0, shortBreak: 999, longBreak: -1 }),
    ).toEqual({ work: 1, shortBreak: 60, longBreak: 1 });
  });

  it("ignores the old global daily goal field", () => {
    expect(normalizeSettings({ work: 30, dailyGoal: 180 })).toEqual({
      work: 30,
      shortBreak: 5,
      longBreak: 20,
    });
  });

  it("normalizes the saved summary range", () => {
    expect(normalizeStatsRange("30d")).toBe("30d");
    expect(normalizeStatsRange("bogus")).toBe("7d");
    expect(normalizeStatsRange(null)).toBe("7d");
  });
});

describe("range windows", () => {
  it("computes rolling range starts", () => {
    expect(getRangeStart("today", TODAY, [])).toBe("2026-03-12");
    expect(getRangeStart("7d", TODAY, [])).toBe("2026-03-06");
    expect(getRangeStart("30d", TODAY, [])).toBe("2026-02-11");
    expect(getRangeStart("6m", TODAY, [])).toBe("2025-09-12");
    expect(
      getRangeStart(
        "all",
        TODAY,
        [
          session({ _id: "old", date: "2025-01-05" }),
          session({ _id: "new", date: "2026-03-01" }),
        ],
      ),
    ).toBe("2025-01-05");
    expect(getRangeStart("all", TODAY, [])).toBeNull();
  });

  it("filters sessions to the selected range", () => {
    const sessions = [
      session({ _id: "outside", date: "2026-03-05" }),
      session({ _id: "start", date: "2026-03-06" }),
      session({ _id: "today", date: TODAY }),
      session({ _id: "future", date: "2026-03-13" }),
      session({ _id: "break", date: "2026-03-07", topic: "Break" }),
    ];
    expect(
      getSessionsInRange(sessions, "7d", TODAY).map((s) => s._id),
    ).toEqual(["start", "today"]);
    expect(
      getSessionsInRange(sessions, "all", TODAY).map((s) => s._id),
    ).toEqual(["outside", "start", "today"]);
    expect(getSessionsInRange(sessions, "today", TODAY).map((s) => s._id)).toEqual([
      "today",
    ]);
  });

  it("labels the selected range", () => {
    expect(getRangeLabel("today", TODAY, TODAY)).toBe("Today");
    expect(getRangeLabel("all", null, TODAY)).toBe("All time");
    expect(getRangeLabel("7d", "2026-03-06", TODAY)).toBe("6–12 Mar 2026");
    expect(getRangeLabel("6m", "2025-09-12", TODAY)).toBe(
      "12 Sept 2025 – 12 Mar 2026",
    );
  });
});

describe("range statistics", () => {
  it("computes totals, best day, weekday and subject stats", () => {
    const stats = getRangeStats(rangeSessions);
    expect(stats.totalMinutes).toBe(190);
    expect(stats.sessionCount).toBe(6);
    expect(stats.activeDays).toBe(4);
    expect(stats.averagePerActiveDay).toBe(48); // 190/4
    expect(stats.averageSessionMinutes).toBe(32); // 190/6
    expect(stats.bestDay).toEqual({ date: "2026-03-09", minutes: 90 });
    expect(stats.bestWeekday).toEqual({
      weekday: 1,
      label: "Monday",
      minutes: 90,
    });
    expect(stats.topTopic).toEqual({ name: "Maths", minutes: 90, share: 47 });
    expect(stats.topics.map((topic) => topic.name)).toEqual([
      "Maths",
      "Web",
      "Work",
    ]);
    expect(stats.topics.reduce((sum, topic) => sum + topic.share, 0)).toBe(100);
    expect(stats.longestStreak).toBe(4);
  });

  it("returns empty statistics without sessions", () => {
    expect(getRangeStats([])).toEqual({
      totalMinutes: 0,
      sessionCount: 0,
      activeDays: 0,
      averagePerActiveDay: 0,
      averageSessionMinutes: 0,
      bestDay: null,
      bestWeekday: null,
      topTopic: null,
      topics: [],
      longestStreak: 0,
    });
  });

  it("builds active-day rows and scales to the best day in range", () => {
    const { days, maxDayMinutes } = getDailyTotals(rangeSessions);
    expect(maxDayMinutes).toBe(90);
    expect(days.map((day) => day.date)).toEqual([
      "2026-03-12",
      "2026-03-11",
      "2026-03-10",
      "2026-03-09",
    ]);
    expect(days[0].totalMinutes).toBe(30);
    expect(days[3].totalMinutes).toBe(90);
    expect(days[3].topics).toEqual([
      { name: "Maths", minutes: 60 },
      { name: "Web", minutes: 30 },
    ]);
    expect(getDailyTotals([])).toEqual({ days: [], maxDayMinutes: 0 });
  });

  it("keeps the scale scoped to the filtered list", () => {
    const onlyTuesday = rangeSessions.filter((s) => s.date === "2026-03-10");
    const { maxDayMinutes } = getDailyTotals(onlyTuesday);
    expect(maxDayMinutes).toBe(20);
  });

  it("counts current and range streaks", () => {
    expect(getCurrentStreak(rangeSessions, TODAY)).toBe(4);
    expect(
      getCurrentStreak(
        [session({ _id: "a", date: "2026-03-11" }), session({ _id: "b", date: "2026-03-10" })],
        TODAY,
      ),
    ).toBe(2);
    expect(
      getCurrentStreak([session({ _id: "a", date: "2026-03-09" })], TODAY),
    ).toBe(0);
  });

  it("counts today's work only and ignores break sessions", () => {
    const sessions = [
      session({ _id: "a", date: TODAY, minutes: 30 }),
      session({ _id: "b", date: TODAY, minutes: 15, topic: "Break" }),
      session({ _id: "c", date: "2026-03-11", minutes: 60 }),
    ];
    expect(getTodayTotal(sessions, TODAY)).toBe(30);
  });
});

describe("formatClock and PomoTimer", () => {
  it("formats MM:SS under an hour and H:MM:SS at or above an hour", () => {
    expect(formatClock(-5)).toBe("00:00");
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(65)).toBe("01:05");
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3661)).toBe("1:01:01");
  });

  it("ignores accidental starts shorter than 30 seconds and clears pausedTime on resume", () => {
    const timer = new PomoTimer();
    timer.initStopwatch("Maths", "Problem set");
    timer.startTime = new Date(Date.now() - 5_000);
    expect(timer.stop()).toBe(0);
    expect(timer.getCompletedWorkMinutes()).toBe(0);

    timer.initStopwatch("Maths", "Problem set");
    timer.startTime = new Date(Date.now() - 90_000);
    timer.pause();
    expect(timer.pausedTime).not.toBeNull();
    timer.resume();
    expect(timer.pausedTime).toBeNull();
    expect(timer.stop()).toBeGreaterThanOrEqual(1);
  });

  it("clamps negative elapsed seconds on clock skew", () => {
    const timer = new PomoTimer();
    timer.initStopwatch("Maths", "Problem set");
    timer.startTime = new Date(Date.now() + 60_000);
    expect(timer.getElapsedSeconds()).toBe(0);
  });

  it("fills the last blank upcoming work phase or appends a new one", () => {
    const timer = new PomoTimer();
    timer.initCycleWithBlocks([
      { id: 1, type: "work", duration: 25 },
      { id: 2, type: "short-break", duration: 5 },
      { id: 3, type: "work", duration: 25 },
    ]);

    // Fills the blank upcoming Work 2 without touching active Work 1
    timer.addFutureTaskPhase({ _id: "t1", title: "Essay", moduleName: "History" }, 30);
    expect(timer.cyclePhases[0].taskId).toBeUndefined();
    expect(timer.cyclePhases[2]).toMatchObject({
      taskId: "t1",
      taskTopic: "History",
      taskName: "Essay",
    });

    // Appends a new Work 3 when no blank upcoming work phase remains
    timer.addFutureTaskPhase({ _id: "t2", title: "Slides" }, 30);
    expect(timer.cyclePhases).toHaveLength(4);
    expect(timer.cyclePhases[3]).toMatchObject({
      type: "work",
      duration: 30,
      label: "Work 3",
      taskId: "t2",
      taskTopic: "Slides",
      taskName: "Slides",
    });
  });

  it("renumbers future work phases after reorder or removal", () => {
    const timer = new PomoTimer();
    timer.initCycleWithBlocks([
      { id: 1, type: "work", duration: 25, taskName: "A" },
      { id: 2, type: "work", duration: 25, taskName: "B" },
      { id: 3, type: "work", duration: 25, taskName: "C" },
    ]);

    expect(timer.swapFuturePhases(1, 2)).toBe(true);
    expect(timer.cyclePhases.map((p) => `${p.label}:${p.taskName}`)).toEqual([
      "Work 1:A",
      "Work 2:C",
      "Work 3:B",
    ]);

    expect(timer.removeFuturePhase(1)).toBe(true);
    expect(timer.cyclePhases.map((p) => `${p.label}:${p.taskName}`)).toEqual([
      "Work 1:A",
      "Work 2:B",
    ]);
  });

  it("syncs taskId, subTaskId and subTaskName onto timer when advancing phases", () => {
    const timer = new PomoTimer();
    timer.initCycleWithBlocks([
      {
        id: 1,
        type: "work",
        duration: 25,
        taskId: "t1",
        taskTopic: "Comp",
        taskName: "Essay",
        subTaskId: "s1",
        subTaskName: "Draft",
      },
      { id: 2, type: "short-break", duration: 5 },
      {
        id: 3,
        type: "work",
        duration: 25,
        taskId: "t1",
        taskTopic: "Comp",
        taskName: "Essay",
        subTaskId: "s2",
        subTaskName: "Edit",
      },
    ]);

    expect(timer.taskId).toBe("t1");
    expect(timer.subTaskId).toBe("s1");
    expect(timer.subTaskName).toBe("Draft");

    timer.advancePhase();
    expect(timer.taskId).toBeUndefined();
    expect(timer.subTaskId).toBeUndefined();

    timer.advancePhase();
    expect(timer.taskId).toBe("t1");
    expect(timer.subTaskId).toBe("s2");
    expect(timer.subTaskName).toBe("Edit");
  });

  it("aggregates task and per-subtask spent minutes and sessions", () => {
    const spent = aggregateTaskSpent(
      [{ _id: "t1" }],
      [
        session({
          _id: "s1",
          date: TODAY,
          time: "09:00",
          minutes: 25,
          taskId: "t1",
          subTaskId: "a",
          subTaskName: "Draft",
        }),
        session({
          _id: "s2",
          date: TODAY,
          time: "10:00",
          minutes: 30,
          taskId: "t1",
          subTaskId: "a",
          subTaskName: "Draft",
        }),
        session({
          _id: "s3",
          date: TODAY,
          time: "11:00",
          minutes: 15,
          taskId: "t1",
        }),
        session({
          _id: "s4",
          date: TODAY,
          time: "11:30",
          minutes: 5,
          topic: "Break",
          taskId: "t1",
          subTaskId: "a",
        }),
      ],
    );
    const task = spent.get("t1");
    expect(task?.minutes).toBe(70);
    expect(task?.sessions.map((s) => s._id)).toEqual(["s3", "s2", "s1"]);
    const subA = task?.bySubTask.get("a");
    expect(subA?.minutes).toBe(55);
    expect(subA?.sessions.map((s) => s._id)).toEqual(["s2", "s1"]);
  });
});
