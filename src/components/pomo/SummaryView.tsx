import { useMemo, useState } from "react";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import { formatDuration } from "../../lib/duration";
import {
  DEFAULT_STATS_RANGE,
  STATS_RANGES,
  TOPIC_COLORS,
  getCurrentStreak,
  getDailyTotals,
  getRangeLabel,
  getRangeStart,
  getRangeStats,
  getSessionsInRange,
  normalizeStatsRange,
  type PomoSession,
  type StatsRange,
  type TopicStat,
} from "../../lib/pomo";
import { Button } from "../ui/Button";
import { Badge, Card, EmptyState, SectionTitle } from "../ui/Feedback";
import { useConfirm } from "../ui/confirmContext";

const RANGE_KEY = "unitrack:pomo:summaryRange";

/** A subject row; `aggregate` marks the folded "Other" bucket, not a real topic. */
type SubjectRow = TopicStat & { aggregate?: boolean };

function loadRange(): StatsRange {
  try {
    return normalizeStatsRange(localStorage.getItem(RANGE_KEY));
  } catch {
    return DEFAULT_STATS_RANGE;
  }
}

function saveRange(range: StatsRange): void {
  try {
    localStorage.setItem(RANGE_KEY, range);
  } catch {
    // Storage may be unavailable; the selection still works for this mount.
  }
}

export function SummaryView({
  sessions,
  onBack,
  removeSession,
  clearAll,
}: {
  sessions: PomoSession[];
  onBack: () => void;
  removeSession: (id: string) => void | Promise<unknown>;
  clearAll: () => void | Promise<unknown>;
}) {
  const today = useTodayLocal();
  const confirm = useConfirm();
  const [range, setRange] = useState<StatsRange>(loadRange);
  const [debugOpen, setDebugOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cleaningSuspicious, setCleaningSuspicious] = useState(false);

  const rangeStart = useMemo(
    () => getRangeStart(range, today, sessions),
    [range, today, sessions],
  );
  const rangeLabel = getRangeLabel(range, rangeStart, today);
  const inRange = useMemo(
    () => getSessionsInRange(sessions, range, today),
    [sessions, range, today],
  );
  const stats = useMemo(() => getRangeStats(inRange), [inRange]);
  const daily = useMemo(() => getDailyTotals(inRange), [inRange]);
  const recentSessions = useMemo(
    () =>
      [...inRange]
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
        .slice(0, 8),
    [inRange],
  );
  const currentStreak = useMemo(
    () => getCurrentStreak(sessions, today),
    [sessions, today],
  );

  const topicColors = useMemo(() => {
    const colors = new Map<string, string>();
    stats.topics.forEach((topic, index) => {
      colors.set(topic.name, TOPIC_COLORS[index % TOPIC_COLORS.length]);
    });
    return colors;
  }, [stats.topics]);

  const subjectRows = useMemo<SubjectRow[]>(() => {
    if (stats.topics.length <= 10) return stats.topics;
    const top = stats.topics.slice(0, 10);
    const restMinutes = stats.topics
      .slice(10)
      .reduce((sum, topic) => sum + topic.minutes, 0);
    return [
      ...top,
      {
        name: "Other",
        minutes: restMinutes,
        share:
          stats.totalMinutes > 0
            ? Math.round((restMinutes / stats.totalMinutes) * 100)
            : 0,
        aggregate: true,
      },
    ];
  }, [stats.topics, stats.totalMinutes]);

  const includeYear =
    range === "all" ||
    (!!rangeStart && rangeStart.slice(0, 4) !== today.slice(0, 4));

  const changeRange = (next: StatsRange) => {
    setRange(next);
    saveRange(next);
  };

  // A session is suspicious if it could only come from a corrupted timer
  // (e.g. a 23h "work" session left running while the tab was suspended).
  const isSuspicious = (session: PomoSession) =>
    session.minutes > 480 || session.minutes <= 0;
  const debugSessions = [...sessions].sort((a, b) => b.minutes - a.minutes);
  const suspicious = debugSessions.filter(isSuspicious);

  const handleDelete = async (id: string) => {
    const ok = await confirm({
      title: "Delete session?",
      message: "This focus session will be permanently removed.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusyId(id);
    try {
      await removeSession(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSuspicious = async () => {
    if (suspicious.length === 0 || cleaningSuspicious) return;
    const ok = await confirm({
      title: `Delete ${suspicious.length} suspicious session${suspicious.length === 1 ? "" : "s"}?`,
      message: "Sessions over 8 hours or with 0 minutes will be permanently removed.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setCleaningSuspicious(true);
    try {
      for (const session of suspicious) {
        await removeSession(session._id);
      }
    } finally {
      setCleaningSuspicious(false);
    }
  };

  const handleClearAll = async () => {
    if (sessions.length === 0) return;
    const ok = await confirm({
      title: "Delete all focus sessions?",
      message: `Delete ALL ${sessions.length} sessions? This cannot be undone.`,
      confirmLabel: "Clear all",
      danger: true,
    });
    if (!ok) return;
    await clearAll();
  };

  const openAllTime = () => changeRange("all");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold font-hand text-3xl text-stone-600">
            Summary
          </h3>
          <p className="mt-0.5 text-xs text-stone-400">
            {rangeLabel} · {stats.activeDays} active day
            {stats.activeDays === 1 ? "" : "s"}
          </p>
        </div>
        {currentStreak > 0 && (
          <Badge tone="rose">{currentStreak} day current streak</Badge>
        )}
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl bg-cream-100 p-1">
        {STATS_RANGES.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={range === option.value}
            onClick={() => changeRange(option.value)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-[10px] font-bold transition-colors sm:text-xs ${
              range === option.value
                ? "bg-white text-stone-700 shadow-sm"
                : "text-stone-400 hover:text-stone-600"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {/* Range-scoped stats */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        <StatCard label="Total focus" value={formatDuration(stats.totalMinutes)} />
        <StatCard
          label="Active days"
          value={String(stats.activeDays)}
          hint={`${formatDuration(stats.averagePerActiveDay)} avg/day`}
        />
        <StatCard
          label="Best day"
          value={stats.bestDay ? formatDayShort(stats.bestDay.date, today) : "—"}
          hint={stats.bestDay ? formatDuration(stats.bestDay.minutes) : "No data"}
        />
        <StatCard
          label="Best weekday"
          value={stats.bestWeekday?.label.slice(0, 3) ?? "—"}
          hint={
            stats.bestWeekday
              ? formatDuration(stats.bestWeekday.minutes)
              : "No data"
          }
        />
        <StatCard
          label="Top subject"
          value={stats.topTopic?.name ?? "—"}
          hint={
            stats.topTopic
              ? `${formatDuration(stats.topTopic.minutes)} · ${stats.topTopic.share}%`
              : "No data"
          }
          valueClassName="text-base"
        />
        <StatCard
          label="Sessions"
          value={String(stats.sessionCount)}
          hint={`${formatDuration(stats.averageSessionMinutes)} avg`}
        />
        <StatCard
          label="Best streak"
          value={`${stats.longestStreak}d`}
          hint="in range"
        />
      </div>

      {stats.topics.length > 0 && (
        <Card>
          <SectionTitle
            right={
              <span className="text-[10px] font-bold text-stone-400">
                {stats.topics.length} subject
                {stats.topics.length === 1 ? "" : "s"}
              </span>
            }
          >
            Subjects
          </SectionTitle>
          <div className="space-y-2">
            {subjectRows.map((topic, index) => {
              const color = topic.aggregate
                ? "#d6d3d1"
                : (topicColors.get(topic.name) ?? "#d6d3d1");
              return (
                <div key={`${topic.name}-${index}`} className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span
                    className="w-28 flex-shrink-0 truncate text-xs font-bold text-stone-600"
                    title={topic.name}
                  >
                    {topic.name}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-cream-100">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, topic.share)}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>
                  <span className="w-10 flex-shrink-0 text-right text-[10px] font-bold text-stone-500">
                    {topic.share}%
                  </span>
                  <span className="w-16 flex-shrink-0 text-right text-[10px] font-bold text-stone-400">
                    {formatDuration(topic.minutes)}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Daily breakdown, scaled to the best day inside this range */}
      <Card>
        <SectionTitle
          right={
            daily.days.length > 0 ? (
              <span className="text-[10px] font-bold text-stone-400">
                best day {formatDuration(daily.maxDayMinutes)}
              </span>
            ) : undefined
          }
        >
          Days
        </SectionTitle>

        {daily.days.length === 0 ? (
          <EmptyState
            title="No focus in this range"
            message={
              range === "all"
                ? "Start a focus cycle or log a session and it will show up here."
                : "Try a longer range to see older sessions."
            }
            action={
              range !== "all" ? (
                <Button variant="secondary" size="sm" onClick={openAllTime}>
                  View all time
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="max-h-80 overflow-y-auto">
            {daily.days.map((day) => {
              const date = new Date(day.date + "T12:00:00");
              const weekday = date.toLocaleDateString("en-GB", {
                weekday: "short",
              });
              const dayLabel = date.toLocaleDateString(
                "en-GB",
                includeYear
                  ? { day: "numeric", month: "short", year: "numeric" }
                  : { day: "numeric", month: "short" },
              );
              const isToday = day.date === today;
              return (
                <div
                  key={day.date}
                  className={`flex items-center gap-2 border-b border-cream-50 py-1.5 text-sm last:border-b-0 ${
                    isToday ? "rounded bg-rose-50/30" : ""
                  }`}
                >
                  <div className="w-20 flex-shrink-0 pl-1 text-[10px] font-bold leading-tight">
                    <span className={isToday ? "text-rose-500" : "text-stone-500"}>
                      {weekday}
                    </span>
                    <span className="block text-stone-400">{dayLabel}</span>
                  </div>
                  <span className="w-16 flex-shrink-0 text-right text-[10px] font-bold text-stone-500">
                    {formatDuration(day.totalMinutes)}
                  </span>
                  <div className="min-w-0 flex-1 max-w-[28rem]">
                    <div className="flex h-3.5 overflow-hidden rounded-full bg-cream-100">
                      {day.topics.map((topic) => {
                        const color =
                          topicColors.get(topic.name) ?? "#d6d3d1";
                        const width =
                          daily.maxDayMinutes > 0
                            ? (topic.minutes / daily.maxDayMinutes) * 100
                            : 0;
                        return (
                          <div
                            key={topic.name}
                            className="h-full"
                            style={{
                              width: `${width}%`,
                              backgroundColor: color,
                            }}
                            title={`${topic.name}: ${formatDuration(topic.minutes)}`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {recentSessions.length > 0 && (
        <Card>
          <SectionTitle
            right={
              <span className="text-[10px] font-bold text-stone-400">
                last {recentSessions.length}
              </span>
            }
          >
            Recent sessions
          </SectionTitle>
          <div className="divide-y divide-cream-100">
            {recentSessions.map((session) => {
              const title = session.subTaskName
                ? session.taskName
                  ? `${session.taskName} → ${session.subTaskName}`
                  : session.subTaskName
                : session.taskName || session.topic || "Work";
              return (
                <div key={session._id} className="py-2 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="w-16 flex-shrink-0 font-bold text-stone-400">
                      {formatDayShort(session.date, today)}
                    </span>
                    <span
                      className="min-w-0 flex-1 truncate font-semibold text-stone-700"
                      title={title}
                    >
                      {title}
                    </span>
                    {session.topic && session.taskName && (
                      <span className="hidden max-w-[90px] truncate rounded bg-lavender-50 px-1.5 py-0.5 text-[9px] font-bold text-lavender-600 sm:inline">
                        {session.topic}
                      </span>
                    )}
                    <span className="flex-shrink-0 font-bold text-stone-500">
                      {formatDuration(session.minutes)}
                    </span>
                  </div>
                  {session.notes && (
                    <p className="mt-0.5 pl-[4.5rem] text-[11px] font-medium text-stone-400">
                      {session.notes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Button variant="secondary" className="w-full" onClick={onBack}>
        Back
      </Button>

      {/* Hidden debug menu — delete corrupted sessions */}
      <div className="pt-1">
        <button
          onClick={() => setDebugOpen((open) => !open)}
          className="w-full select-none text-center text-[10px] font-bold uppercase tracking-widest text-stone-200 transition-colors hover:text-stone-400"
        >
          debug
        </button>

        {debugOpen && (
          <div className="mt-2 overflow-hidden rounded-xl border border-stone-200 bg-white">
            <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50 px-3 py-2">
              <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Sessions debug
              </span>
              <span className="text-[10px] font-bold text-stone-400">
                {sessions.length} total
              </span>
            </div>

            <div className="flex gap-2 border-b border-cream-100 px-3 py-2">
              <button
                onClick={handleDeleteSuspicious}
                disabled={suspicious.length === 0}
                className="flex-1 rounded-lg bg-rose-50 py-1.5 text-[10px] font-bold text-rose-500 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Delete suspicious ({suspicious.length})
              </button>
              <button
                onClick={handleClearAll}
                disabled={sessions.length === 0}
                className="flex-1 rounded-lg bg-stone-100 py-1.5 text-[10px] font-bold text-stone-500 transition-colors hover:bg-stone-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Clear all
              </button>
            </div>

            {debugSessions.length === 0 ? (
              <p className="py-4 text-center text-xs text-stone-400">No sessions.</p>
            ) : (
              <div className="max-h-64 overflow-y-auto">
                {debugSessions.map((session) => {
                  const bad = isSuspicious(session);
                  return (
                    <div
                      key={session._id}
                      className={`flex items-center gap-2 border-b border-cream-50 px-3 py-2 text-xs ${
                        bad ? "bg-rose-50/60" : ""
                      }`}
                    >
                      <span className="w-16 flex-shrink-0 font-bold text-stone-400">
                        {session.date}
                      </span>
                      <span className="w-12 flex-shrink-0 text-stone-400">
                        {session.time?.slice(0, 5)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-stone-600">
                          {session.topic || "Work"}
                          {session.subTaskName ? ` · ${session.subTaskName}` : ""}
                        </span>
                        {session.notes && (
                          <span className="block truncate text-[10px] text-stone-400">
                            {session.notes}
                          </span>
                        )}
                      </div>
                      <span
                        className={`w-14 flex-shrink-0 text-right font-bold ${
                          bad ? "text-rose-500" : "text-stone-500"
                        }`}
                      >
                        {formatDuration(session.minutes)}
                      </span>
                      <button
                        onClick={() => handleDelete(session._id)}
                        disabled={busyId === session._id}
                        aria-label="Delete session"
                        className="flex-shrink-0 text-stone-300 transition-colors hover:text-rose-500 disabled:opacity-40"
                      >
                        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function formatDayShort(date: string, today: string): string {
  const parsed = new Date(date + "T12:00:00");
  if (date === today) return "Today";
  return parsed.toLocaleDateString(
    "en-GB",
    date.slice(0, 4) === today.slice(0, 4)
      ? { day: "numeric", month: "short" }
      : { day: "numeric", month: "short", year: "numeric" },
  );
}

function StatCard({
  label,
  value,
  hint,
  valueClassName = "",
}: {
  label: string;
  value: string;
  hint?: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-xl border border-cream-200 bg-white p-3 text-center transition-colors hover:border-lavender-200">
      <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
        {label}
      </div>
      <div
        className={`truncate text-lg font-bold text-lavender-500 font-pomo ${valueClassName}`}
        title={value}
      >
        {value}
      </div>
      {hint && (
        <div className="mt-0.5 text-[10px] font-medium text-stone-400">{hint}</div>
      )}
    </div>
  );
}
