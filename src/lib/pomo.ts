import { addDaysLocal, getTodayLocal, startOfWeekLocal } from "./date";

export interface SessionTaskRef {
  taskId?: string;
  taskName?: string;
}

export type AddSessionFn = (
  date: string,
  time: string,
  minutes: number,
  topic: string,
  task?: SessionTaskRef,
) => Promise<unknown>;

export interface PomoSession {
  _id: string;
  date: string;
  time: string;
  minutes: number;
  topic: string;
  taskId?: string;
  taskName?: string;
}

export interface PomoSettings {
  work: number;
  shortBreak: number;
  longBreak: number;
  dailyGoal: number;
}

export interface CycleBlock {
  type: "work" | "short-break" | "long-break";
  duration: number;
  id: number;
  taskId?: string;
  taskTopic?: string;
  taskName?: string;
}

export const DEFAULT_SETTINGS: PomoSettings = {
  work: 25,
  shortBreak: 5,
  longBreak: 20,
  dailyGoal: 120,
};

export const TOPIC_COLORS = [
  "#f4a7b9",
  "#c4b5e3",
  "#98d9c2",
  "#f9ca76",
  "#7ec8e3",
  "#e8a87c",
  "#a7c5eb",
  "#f7cac9",
  "#8b5a83",
  "#6b8e9e",
];

export function clampSetting(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizeSettings(value: unknown): PomoSettings {
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const read = (
    key: keyof PomoSettings,
    fallback: number,
    min: number,
    max: number,
  ): number => {
    const n = Number(raw[key]);
    return Number.isFinite(n) ? clampSetting(n, min, max) : fallback;
  };
  return {
    work: read("work", DEFAULT_SETTINGS.work, 1, 180),
    shortBreak: read("shortBreak", DEFAULT_SETTINGS.shortBreak, 1, 60),
    longBreak: read("longBreak", DEFAULT_SETTINGS.longBreak, 1, 120),
    dailyGoal: read("dailyGoal", DEFAULT_SETTINGS.dailyGoal, 15, 720),
  };
}

/** Legacy sentinel: older builds stored break time as a session topic. */
export function isBreakSession(session: PomoSession): boolean {
  return session.topic === "Break";
}

export function getTodayTotal(
  sessions: PomoSession[],
  today = getTodayLocal(),
): number {
  return Math.round(
    sessions
      .filter((s) => s.date === today && !isBreakSession(s))
      .reduce((sum, s) => sum + s.minutes, 0),
  );
}

function monthStart(today: string): string {
  return `${today.slice(0, 8)}01`;
}

export function getStatistics(sessions: PomoSession[], today = getTodayLocal()) {
  const workSessions = sessions.filter((s) => !isBreakSession(s));
  if (workSessions.length === 0) {
    return {
      total: 0,
      thisWeek: 0,
      thisMonth: 0,
      currentStreak: 0,
      bestDay: null as { date: string; minutes: number } | null,
      topTopic: null as { name: string; minutes: number } | null,
    };
  }

  const total = Math.round(
    workSessions.reduce((sum, s) => sum + s.minutes, 0),
  );

  const weekStart = startOfWeekLocal(today);
  const thisWeek = Math.round(
    workSessions
      .filter((s) => s.date >= weekStart)
      .reduce((sum, s) => sum + s.minutes, 0),
  );

  const monthStartStr = monthStart(today);
  const thisMonth = Math.round(
    workSessions
      .filter((s) => s.date >= monthStartStr)
      .reduce((sum, s) => sum + s.minutes, 0),
  );

  const dates = [...new Set(workSessions.map((s) => s.date))].sort().reverse();
  let currentStreak = 0;
  if (dates.length > 0) {
    const yesterday = addDaysLocal(today, -1);
    let expected = dates[0] === today ? today : dates[0] === yesterday ? yesterday : null;
    if (expected) {
      for (const date of dates) {
        if (date !== expected) break;
        currentStreak++;
        expected = addDaysLocal(expected, -1);
      }
    }
  }

  const dayTotals: Record<string, number> = {};
  for (const session of workSessions) {
    dayTotals[session.date] = (dayTotals[session.date] || 0) + session.minutes;
  }
  const bestDayEntry = Object.entries(dayTotals).sort((a, b) => b[1] - a[1])[0];
  const bestDay = bestDayEntry
    ? { date: bestDayEntry[0], minutes: Math.round(bestDayEntry[1]) }
    : null;

  const topicTotals: Record<string, number> = {};
  for (const session of workSessions) {
    const topic = session.topic || "Work";
    topicTotals[topic] = (topicTotals[topic] || 0) + session.minutes;
  }
  const topTopicEntry = Object.entries(topicTotals).sort((a, b) => b[1] - a[1])[0];
  const topTopic = topTopicEntry
    ? { name: topTopicEntry[0], minutes: Math.round(topTopicEntry[1]) }
    : null;

  return { total, thisWeek, thisMonth, currentStreak, bestDay, topTopic };
}

export function getTotalsByDate(
  sessions: PomoSession[],
): { date: string; topics: Record<string, number> }[] {
  const totals: Record<string, Record<string, number>> = {};
  for (const session of sessions) {
    if (isBreakSession(session)) continue;
    if (!totals[session.date]) totals[session.date] = {};
    const topic = session.topic || "Work";
    totals[session.date][topic] = Math.round(
      (totals[session.date][topic] || 0) + session.minutes,
    );
  }
  const dates = Object.keys(totals).sort();
  if (dates.length === 0) return [];

  const result: { date: string; topics: Record<string, number> }[] = [];
  let cursor = dates[0];
  const end = dates[dates.length - 1];
  for (let i = 0; i < 400 && cursor <= end; i++) {
    result.push({ date: cursor, topics: totals[cursor] || {} });
    cursor = addDaysLocal(cursor, 1);
  }
  return result;
}

export interface TaskSpent {
  minutes: number;
  sessions: PomoSession[];
}

/** Aggregate saved work sessions per task (only explicitly linked sessions). */
export function aggregateTaskSpent(
  todos: { _id: string }[] | null | undefined,
  sessions: PomoSession[],
): Map<string, TaskSpent> {
  const ids = new Set((todos ?? []).map((todo) => todo._id));
  const spent = new Map<string, TaskSpent>();
  for (const session of sessions) {
    if (!session.taskId || !ids.has(session.taskId)) continue;
    if (isBreakSession(session)) continue;
    let entry = spent.get(session.taskId);
    if (!entry) {
      entry = { minutes: 0, sessions: [] };
      spent.set(session.taskId, entry);
    }
    entry.minutes += session.minutes;
    entry.sessions.push(session);
  }
  for (const entry of spent.values()) {
    entry.sessions.sort((a, b) =>
      `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`),
    );
  }
  return spent;
}
