import { useRef, useState } from "react";
import { getTodayLocal } from "../../lib/date";
import { formatDuration } from "../../lib/duration";
import {
  getStatistics,
  getTotalsByDate,
  TOPIC_COLORS,
  type PomoSession,
} from "../../lib/pomo";

/* ── Summary View ── */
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
  const stats = getStatistics(sessions);
  const totals = getTotalsByDate(sessions);
  const topicMap = useRef(new Map<string, string>());
  const [debugOpen, setDebugOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // A session is suspicious if it could only come from a corrupted timer
  // (e.g. a 23h "work" session left running while the tab was suspended).
  const isSuspicious = (s: PomoSession) => s.minutes > 480 || s.minutes <= 0;
  const debugSessions = [...sessions].sort((a, b) => b.minutes - a.minutes);
  const suspicious = debugSessions.filter(isSuspicious);

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this session?")) return;
    setBusyId(id);
    try {
      await removeSession(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSuspicious = async () => {
    if (suspicious.length === 0) return;
    if (!confirm(`Delete ${suspicious.length} suspicious session(s)?`)) return;
    for (const s of suspicious) {
      await removeSession(s._id);
    }
  };

  const handleClearAll = async () => {
    if (sessions.length === 0) return;
    if (!confirm(`Delete ALL ${sessions.length} sessions? This cannot be undone.`)) return;
    await clearAll();
  };

  let colorIdx = topicMap.current.size;
  const allTopics = new Set<string>();
  totals.forEach((d) => Object.keys(d.topics).forEach((t) => allTopics.add(t)));
  allTopics.forEach((t) => {
    if (!topicMap.current.has(t)) {
      topicMap.current.set(t, TOPIC_COLORS[colorIdx % TOPIC_COLORS.length]);
      colorIdx++;
    }
  });

  return (
    <div className="space-y-5">
      <h3 className="text-lg font-bold font-hand text-3xl text-stone-600">Summary</h3>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <StatCard label="Total" value={formatDuration(stats.total)} />
        <StatCard label="This Week" value={formatDuration(stats.thisWeek)} />
        <StatCard label="This Month" value={formatDuration(stats.thisMonth)} />
        <StatCard label="Streak" value={`${stats.currentStreak}d`} />
        <StatCard
          label="Best Day"
          value={stats.bestDay ? formatDuration(stats.bestDay.minutes) : "—"}
        />
        <StatCard label="Top Topic" value={stats.topTopic?.name ?? "—"} />
      </div>

      {/* Day-by-day */}
      <h4 className="text-sm font-bold text-stone-500 uppercase tracking-wider">Breakdown</h4>

      {totals.length === 0 ? (
        <p className="text-sm text-stone-400 text-center py-8">No sessions yet. Start your first cycle!</p>
      ) : (
        <div className="bg-white rounded-xl border border-cream-200 overflow-hidden">
          {/* Legend */}
          <div className="flex flex-wrap gap-3 px-4 py-2 bg-cream-50 border-b border-cream-100">
            {[...allTopics].map((t) => (
              <div key={t} className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
                <div
                  className="w-3 h-3 rounded"
                  style={{ backgroundColor: topicMap.current.get(t) }}
                />
                {t}
              </div>
            ))}
          </div>

          <div className="max-h-72 overflow-y-auto">
            {[...totals].reverse().map((day) => {
              const dayTotal = Math.round(Object.values(day.topics as Record<string, number>).reduce((a, b) => a + b, 0));
              const h = Math.floor(dayTotal / 60);
              const m = dayTotal % 60;
              const maxMins = Math.max(...totals.map((d) => Math.round(Object.values(d.topics as Record<string, number>).reduce((a, b) => a + b, 0))));
              const todayStr = getTodayLocal();
              const isToday = day.date === todayStr;
              return (
                <div
                  key={day.date}
                  className={`flex items-center gap-3 px-4 py-2 border-b border-cream-50 text-sm ${isToday ? "bg-rose-50/30" : ""}`}
                >
                  <span className={`w-24 text-xs font-bold flex-shrink-0 ${isToday ? "text-rose-500" : "text-stone-500"}`}>
                    {new Date(day.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    {isToday && " · today"}
                  </span>
                  <span className="w-16 text-xs font-bold text-stone-400 text-right flex-shrink-0">
                    {h > 0 ? `${h}h${String(m).padStart(2, "0")}m` : `${m}m`}
                  </span>
                  <div className="flex-1 flex gap-0.5 items-center">
                    <div className="flex-1 h-4 bg-cream-100 rounded-full overflow-hidden flex">
                      {Object.entries(day.topics as Record<string, number>).map(([topic, mins]) => {
                        const w = maxMins > 0 ? (mins / maxMins) * 100 : 0;
                        return (
                          <div
                            key={topic}
                            className="h-full"
                            style={{ width: `${w}%`, backgroundColor: topicMap.current.get(topic) }}
                            title={`${topic}: ${mins.toFixed(0)}m`}
                          />
                        );
                      })}
                    </div>
                    <span className="text-[10px] font-bold text-stone-400 w-8 text-right flex-shrink-0">
                      {dayTotal.toFixed(0)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <button onClick={onBack} className="w-full py-2.5 bg-cream-100 hover:bg-cream-200 text-stone-500 font-bold rounded-xl text-sm transition-colors">
        Back
      </button>

      {/* Hidden debug menu — delete corrupted sessions */}
      <div className="pt-1">
        <button
          onClick={() => setDebugOpen((o) => !o)}
          className="w-full text-center text-[10px] font-bold uppercase tracking-widest text-stone-200 hover:text-stone-400 transition-colors select-none"
        >
          debug
        </button>

        {debugOpen && (
          <div className="mt-2 bg-white rounded-xl border border-stone-200 overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 bg-stone-50 border-b border-stone-100">
              <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">
                Sessions debug
              </span>
              <span className="text-[10px] font-bold text-stone-400">
                {sessions.length} total
              </span>
            </div>

            <div className="flex gap-2 px-3 py-2 border-b border-cream-100">
              <button
                onClick={handleDeleteSuspicious}
                disabled={suspicious.length === 0}
                className="flex-1 py-1.5 text-[10px] font-bold rounded-lg bg-rose-50 text-rose-500 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Delete suspicious ({suspicious.length})
              </button>
              <button
                onClick={handleClearAll}
                disabled={sessions.length === 0}
                className="flex-1 py-1.5 text-[10px] font-bold rounded-lg bg-stone-100 text-stone-500 hover:bg-stone-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Clear all
              </button>
            </div>

            {debugSessions.length === 0 ? (
              <p className="text-xs text-stone-400 text-center py-4">No sessions.</p>
            ) : (
              <div className="max-h-64 overflow-y-auto">
                {debugSessions.map((s) => {
                  const bad = isSuspicious(s);
                  return (
                    <div
                      key={s._id}
                      className={`flex items-center gap-2 px-3 py-2 border-b border-cream-50 text-xs ${bad ? "bg-rose-50/60" : ""}`}
                    >
                      <span className="w-16 flex-shrink-0 text-stone-400 font-bold">{s.date}</span>
                      <span className="w-12 flex-shrink-0 text-stone-400">{s.time?.slice(0, 5)}</span>
                      <span className="flex-1 min-w-0 truncate text-stone-600 font-medium">
                        {s.topic || "Work"}
                      </span>
                      <span className={`w-14 flex-shrink-0 text-right font-bold ${bad ? "text-rose-500" : "text-stone-500"}`}>
                        {formatDuration(s.minutes)}
                      </span>
                      <button
                        onClick={() => handleDelete(s._id)}
                        disabled={busyId === s._id}
                        aria-label="Delete session"
                        className="flex-shrink-0 text-stone-300 hover:text-rose-500 disabled:opacity-40 transition-colors"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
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

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white rounded-xl border border-cream-200 p-3 text-center hover:border-lavender-200 transition-colors">
      <div className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mb-1">
        {label}
      </div>
      <div className="text-lg font-bold text-lavender-500 font-pomo">
        {value}
      </div>
    </div>
  );
}
