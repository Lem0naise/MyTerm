import { addDaysYmd, addMonthsYmd, dayOfWeekYmd } from "./dates";
import {
  aggregateSpent,
  computeProjectProgress,
  type AggregatedSpent,
  type SubTaskLike,
} from "./planning";

export { aggregateSpent };
export type { AggregatedSpent };

export type FocusStatsRange = "today" | "7d" | "30d" | "6m" | "all";

export interface FocusSessionLike {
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

export interface DailyTotal {
  date: string;
  totalMinutes: number;
  topics: { name: string; minutes: number }[];
}

const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** Legacy sentinel: older builds stored break time as a session topic. */
export function isBreakSession(session: { topic: string }): boolean {
  return session.topic === "Break";
}

function workSessionsUpTo<T extends FocusSessionLike>(
  sessions: T[],
  today: string,
): T[] {
  return sessions.filter((s) => !isBreakSession(s) && s.date <= today);
}

export function getRangeStartYmd(
  range: FocusStatsRange,
  today: string,
  sessions: FocusSessionLike[],
): string | null {
  switch (range) {
    case "today":
      return today;
    case "7d":
      return addDaysYmd(today, -6);
    case "30d":
      return addDaysYmd(today, -29);
    case "6m":
      return addMonthsYmd(today, -6);
    case "all": {
      const dates = workSessionsUpTo(sessions, today)
        .map((s) => s.date)
        .sort();
      return dates[0] ?? null;
    }
  }
}

export function getSessionsInRangeYmd<T extends FocusSessionLike>(
  sessions: T[],
  range: FocusStatsRange,
  today: string,
  customStart?: string,
  customEnd?: string,
): T[] {
  if (customStart || customEnd) {
    const end = customEnd ?? today;
    return sessions.filter(
      (s) =>
        !isBreakSession(s) &&
        s.date <= end &&
        (!customStart || s.date >= customStart),
    );
  }
  const start = getRangeStartYmd(range, today, sessions);
  return sessions.filter(
    (s) =>
      !isBreakSession(s) &&
      s.date <= today &&
      (start === null || s.date >= start),
  );
}

function longestStreakYmd(activeDates: string[]): number {
  const dates = [...new Set(activeDates)].sort();
  let best = 0;
  let current = 0;
  let previous: string | null = null;
  for (const date of dates) {
    if (previous && addDaysYmd(previous, 1) === date) {
      current++;
    } else {
      current = 1;
    }
    previous = date;
    if (current > best) best = current;
  }
  return best;
}

export function getCurrentStreakYmd(
  sessions: FocusSessionLike[],
  today: string,
): number {
  const dates = [
    ...new Set(workSessionsUpTo(sessions, today).map((s) => s.date)),
  ]
    .sort()
    .reverse();
  if (dates.length === 0) return 0;

  const yesterday = addDaysYmd(today, -1);
  let expected: string | null =
    dates[0] === today ? today : dates[0] === yesterday ? yesterday : null;
  if (!expected) return 0;

  let streak = 0;
  for (const date of dates) {
    if (date !== expected) break;
    streak++;
    expected = addDaysYmd(expected, -1);
  }
  return streak;
}

export function computeRangeStats(inRange: FocusSessionLike[]): RangeStats {
  const work = inRange.filter((s) => !isBreakSession(s));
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
    const weekday = dayOfWeekYmd(session.date);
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
    longestStreak: longestStreakYmd(activeDates),
  };
}

export function computeDailyTotals(inRange: FocusSessionLike[]): {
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
        .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
      return {
        date,
        totalMinutes: ordered.reduce((sum, t) => sum + t.minutes, 0),
        topics: ordered,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const maxDayMinutes = days.reduce((m, d) => Math.max(m, d.totalMinutes), 0);
  return { days, maxDayMinutes };
}

export function computeTaskProgress(
  todo: {
    _id?: string;
    title?: string;
    category?: string;
    subTasks?: (Partial<SubTaskLike> & { done: boolean })[];
    manualProgress?: number;
    estimateMinutes?: number;
  },
  spent?: AggregatedSpent,
): number | null {
  const normalizedSubTasks: SubTaskLike[] | undefined = todo.subTasks?.map((s, i) => ({
    id: s.id ?? `st_${i}`,
    title: s.title ?? "",
    done: s.done,
    completedAt: s.completedAt,
    estimateMinutes: s.estimateMinutes,
    plannedDate: s.plannedDate,
    focusDate: s.focusDate,
    focusOrder: s.focusOrder,
    dismissedDate: s.dismissedDate,
    notes: s.notes,
    links: s.links,
  }));
  return computeProjectProgress(
    {
      _id: todo._id ?? "",
      title: todo.title ?? "",
      category: todo.category,
      subTasks: normalizedSubTasks,
      manualProgress: todo.manualProgress,
      estimateMinutes: todo.estimateMinutes,
    },
    spent,
  ).progressPercent;
}

export function aggregateSpentByTask(
  sessions: FocusSessionLike[],
): Map<string, { minutes: number; sessionCount: number }> {
  return aggregateSpent(sessions).byTask;
}
