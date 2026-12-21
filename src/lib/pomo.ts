import { addDaysLocal, addMonthsLocal, getTodayLocal } from "./date";

export interface SessionTaskRef {
  taskId?: string;
  taskName?: string;
  subTaskId?: string;
  subTaskName?: string;
  notes?: string;
}

export interface SessionUpdatePatch {
  notes?: string | null;
  topic?: string;
  taskId?: string | null;
  taskName?: string | null;
  subTaskId?: string | null;
  subTaskName?: string | null;
}

export type AddSessionFn = (
  date: string,
  time: string,
  minutes: number,
  topic: string,
  task?: SessionTaskRef,
) => Promise<string | undefined>;

export interface PomoSession {
  _id: string;
  date: string;
  time: string;
  minutes: number;
  topic: string;
  taskId?: string;
  taskName?: string;
  subTaskId?: string;
  subTaskName?: string;
  notes?: string;
}

export interface PomoSettings {
  work: number;
  shortBreak: number;
  longBreak: number;
}

export interface CycleBlock {
  type: "work" | "short-break" | "long-break";
  duration: number;
  id: number;
  taskId?: string;
  taskTopic?: string;
  taskName?: string;
  subTaskId?: string;
  subTaskName?: string;
}

export const DEFAULT_SETTINGS: PomoSettings = {
  work: 25,
  shortBreak: 5,
  longBreak: 20,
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

export const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export type StatsRange = "today" | "7d" | "30d" | "6m" | "all";

export const DEFAULT_STATS_RANGE: StatsRange = "7d";

export const STATS_RANGES: { value: StatsRange; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "6m", label: "6 months" },
  { value: "all", label: "All time" },
];

export function isStatsRange(value: unknown): value is StatsRange {
  return STATS_RANGES.some((range) => range.value === value);
}

export function normalizeStatsRange(value: unknown): StatsRange {
  return isStatsRange(value) ? value : DEFAULT_STATS_RANGE;
}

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

function workSessionsUpTo(sessions: PomoSession[], today: string): PomoSession[] {
  return sessions.filter((s) => !isBreakSession(s) && s.date <= today);
}

/** Inclusive start date for a rolling summary range; null when there is none. */
export function getRangeStart(
  range: StatsRange,
  today: string,
  sessions: PomoSession[],
): string | null {
  switch (range) {
    case "today":
      return today;
    case "7d":
      return addDaysLocal(today, -6);
    case "30d":
      return addDaysLocal(today, -29);
    case "6m":
      return addMonthsLocal(today, -6);
    case "all": {
      const dates = workSessionsUpTo(sessions, today)
        .map((session) => session.date)
        .sort();
      return dates[0] ?? null;
    }
  }
}

/** Sessions inside the selected rolling range, excluding breaks and future dates. */
export function getSessionsInRange(
  sessions: PomoSession[],
  range: StatsRange,
  today: string,
): PomoSession[] {
  const start = getRangeStart(range, today, sessions);
  return sessions.filter(
    (session) =>
      !isBreakSession(session) &&
      session.date <= today &&
      (start === null || session.date >= start),
  );
}

/** A compact human label for the selected range. */
export function getRangeLabel(
  range: StatsRange,
  start: string | null,
  today: string,
): string {
  if (range === "all") return "All time";
  if (range === "today") return "Today";
  if (!start) return "No sessions";

  const startDate = new Date(start + "T12:00:00");
  const endDate = new Date(today + "T12:00:00");
  const startMonth = startDate.toLocaleDateString("en-GB", { month: "short" });
  const endMonth = endDate.toLocaleDateString("en-GB", { month: "short" });
  const startYear = startDate.getFullYear();
  const endYear = endDate.getFullYear();

  if (startYear === endYear && startDate.getMonth() === endDate.getMonth()) {
    return `${startDate.getDate()}–${endDate.getDate()} ${endMonth} ${endYear}`;
  }
  if (startYear === endYear) {
    return `${startDate.getDate()} ${startMonth} – ${endDate.getDate()} ${endMonth} ${endYear}`;
  }
  return `${startDate.getDate()} ${startMonth} ${startYear} – ${endDate.getDate()} ${endMonth} ${endYear}`;
}

export interface TopicStat {
  name: string;
  minutes: number;
  share: number;
}

export interface RangeStats {
  totalMinutes: number;
  sessionCount: number;
  activeDays: number;
  averagePerActiveDay: number;
  averageSessionMinutes: number;
  bestDay: { date: string; minutes: number } | null;
  bestWeekday: { weekday: number; label: string; minutes: number } | null;
  topTopic: TopicStat | null;
  topics: TopicStat[];
  longestStreak: number;
}

function longestStreak(activeDates: string[]): number {
  const dates = [...new Set(activeDates)].sort();
  let best = 0;
  let current = 0;
  let previous: string | null = null;
  for (const date of dates) {
    if (previous && addDaysLocal(previous, 1) === date) {
      current++;
    } else {
      current = 1;
    }
    previous = date;
    if (current > best) best = current;
  }
  return best;
}

/** Current streak across all past work sessions, ending today or yesterday. */
export function getCurrentStreak(
  sessions: PomoSession[],
  today = getTodayLocal(),
): number {
  const dates = [
    ...new Set(workSessionsUpTo(sessions, today).map((session) => session.date)),
  ].sort().reverse();
  if (dates.length === 0) return 0;

  const yesterday = addDaysLocal(today, -1);
  let expected =
    dates[0] === today ? today : dates[0] === yesterday ? yesterday : null;
  if (!expected) return 0;

  let streak = 0;
  for (const date of dates) {
    if (date !== expected) break;
    streak++;
    expected = addDaysLocal(expected, -1);
  }
  return streak;
}

/** All statistics for an already range-filtered session list. */
export function getRangeStats(inRange: PomoSession[]): RangeStats {
  const work = inRange.filter((session) => !isBreakSession(session));
  if (work.length === 0) {
    return {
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
    };
  }

  const dayTotals = new Map<string, number>();
  const topicTotals = new Map<string, number>();
  const weekdayTotals = Array.from({ length: 7 }, () => 0);
  const weekdayDates = Array.from({ length: 7 }, () => new Set<string>());

  let totalMinutes = 0;
  for (const session of work) {
    const minutes = Math.max(0, session.minutes);
    totalMinutes += minutes;
    dayTotals.set(session.date, (dayTotals.get(session.date) ?? 0) + minutes);
    const topic = session.topic || "Work";
    topicTotals.set(topic, (topicTotals.get(topic) ?? 0) + minutes);
    const weekday = new Date(session.date + "T12:00:00").getDay();
    weekdayTotals[weekday] += minutes;
    weekdayDates[weekday].add(session.date);
  }

  let bestDay: RangeStats["bestDay"] = null;
  for (const [date, minutes] of dayTotals) {
    if (
      !bestDay ||
      minutes > bestDay.minutes ||
      (minutes === bestDay.minutes && date > bestDay.date)
    ) {
      bestDay = { date, minutes: Math.round(minutes) };
    }
  }

  let bestWeekday: RangeStats["bestWeekday"] = null;
  let bestWeekdayAverage = -1;
  for (let weekday = 0; weekday < 7; weekday++) {
    const minutes = weekdayTotals[weekday];
    if (minutes <= 0) continue;
    const average = minutes / Math.max(1, weekdayDates[weekday].size);
    if (
      !bestWeekday ||
      minutes > bestWeekday.minutes ||
      (minutes === bestWeekday.minutes && average > bestWeekdayAverage)
    ) {
      bestWeekday = {
        weekday,
        label: WEEKDAY_LABELS[weekday],
        minutes: Math.round(minutes),
      };
      bestWeekdayAverage = average;
    }
  }

  const topics: TopicStat[] = [...topicTotals.entries()]
    .map(([name, minutes]) => ({
      name,
      minutes: Math.round(minutes),
      share: totalMinutes > 0 ? Math.round((minutes / totalMinutes) * 100) : 0,
    }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));

  const activeDates = [...dayTotals.keys()];
  const activeDays = activeDates.length;

  return {
    totalMinutes: Math.round(totalMinutes),
    sessionCount: work.length,
    activeDays,
    averagePerActiveDay: Math.round(totalMinutes / activeDays),
    averageSessionMinutes: Math.round(totalMinutes / work.length),
    bestDay,
    bestWeekday,
    topTopic: topics[0] ?? null,
    topics,
    longestStreak: longestStreak(activeDates),
  };
}

export interface DailyTotal {
  date: string;
  totalMinutes: number;
  topics: { name: string; minutes: number }[];
}

/**
 * Active-day rows for the summary chart, newest first, plus the bar scale.
 * `maxDayMinutes` is the best completed day **inside the same range**.
 */
export function getDailyTotals(inRange: PomoSession[]): {
  days: DailyTotal[];
  maxDayMinutes: number;
} {
  const byDate = new Map<string, Map<string, number>>();
  for (const session of inRange) {
    if (isBreakSession(session)) continue;
    const topics = byDate.get(session.date) ?? new Map<string, number>();
    const topic = session.topic || "Work";
    topics.set(topic, (topics.get(topic) ?? 0) + session.minutes);
    byDate.set(session.date, topics);
  }

  const days: DailyTotal[] = [...byDate.entries()]
    .map(([date, topics]) => {
      const ordered = [...topics.entries()]
        .map(([name, minutes]) => ({ name, minutes: Math.round(minutes) }))
        .sort(
          (a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name),
        );
      return {
        date,
        totalMinutes: ordered.reduce((sum, topic) => sum + topic.minutes, 0),
        topics: ordered,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const maxDayMinutes = days.reduce(
    (max, day) => Math.max(max, day.totalMinutes),
    0,
  );
  return { days, maxDayMinutes };
}

export interface TaskSpent {
  minutes: number;
  sessions: PomoSession[];
  bySubTask: Map<string, { minutes: number; sessions: PomoSession[] }>;
}

/** Aggregate saved work sessions per task (and per sub-task when linked). */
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
      entry = { minutes: 0, sessions: [], bySubTask: new Map() };
      spent.set(session.taskId, entry);
    }
    entry.minutes += session.minutes;
    entry.sessions.push(session);
    if (session.subTaskId) {
      let subEntry = entry.bySubTask.get(session.subTaskId);
      if (!subEntry) {
        subEntry = { minutes: 0, sessions: [] };
        entry.bySubTask.set(session.subTaskId, subEntry);
      }
      subEntry.minutes += session.minutes;
      subEntry.sessions.push(session);
    }
  }
  const sortNewest = (a: PomoSession, b: PomoSession) =>
    `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`);
  for (const entry of spent.values()) {
    entry.sessions.sort(sortNewest);
    for (const subEntry of entry.bySubTask.values()) {
      subEntry.sessions.sort(sortNewest);
    }
  }
  return spent;
}
