import { useState } from "react";
import { formatDuration } from "../../lib/duration";
import { getTodayTotal, type PomoSession } from "../../lib/pomo";

const GOAL_PRESETS = [30, 60, 90, 120];

/* ── Menu View ── */
export function MenuView({
  sessions,
  today,
  goal,
  onSetGoal,
  pomoMode,
  onModeChange,
  hasActiveTimer,
  onResume,
  onBegin,
  onLog,
  onSummary,
}: {
  sessions: PomoSession[];
  today: string;
  goal: number;
  onSetGoal: (minutes: number) => void;
  pomoMode: "timer" | "stopwatch";
  onModeChange: (m: "timer" | "stopwatch") => void;
  hasActiveTimer: boolean;
  onResume: () => void;
  onBegin: () => void;
  onLog: () => void;
  onSummary: () => void;
}) {
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(goal > 0 ? String(goal) : "");
  const todayTotal = getTodayTotal(sessions, today);
  const pct = goal > 0 ? Math.min((todayTotal / goal) * 100, 100) : 0;
  const reached = goal > 0 && todayTotal >= goal;

  const saveGoal = () => {
    const parsed = Number(goalInput);
    const minutes = Number.isFinite(parsed)
      ? Math.min(1440, Math.max(0, Math.round(parsed)))
      : 0;
    onSetGoal(minutes);
    setEditingGoal(false);
  };

  return (
    <div className="space-y-5">
      {/* Daily Goal */}
      <div className="bg-white rounded-2xl border border-cream-200 p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-2xl font-bold font-hand text-stone-600">
            today's goal
          </h3>
          {!editingGoal && (
            <button
              onClick={() => {
                setGoalInput(goal > 0 ? String(goal) : "");
                setEditingGoal(true);
              }}
              className="text-xs font-bold text-rose-400 hover:text-rose-500"
            >
              {goal > 0 ? "Edit" : "Set goal"}
            </button>
          )}
        </div>

        {editingGoal ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {GOAL_PRESETS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => setGoalInput(String(minutes))}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                    goalInput === String(minutes)
                      ? "bg-rose-100 text-rose-600"
                      : "bg-cream-100 text-stone-500 hover:bg-cream-200"
                  }`}
                >
                  {formatDuration(minutes)}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                value={goalInput}
                onChange={(event) => setGoalInput(event.target.value)}
                min={0}
                max={1440}
                step={15}
                placeholder="0 = no goal"
                aria-label="Today's focus goal in minutes"
                className="flex-1 px-3 py-2 text-sm border border-cream-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-300"
                autoFocus
                onKeyDown={(event) => {
                  if (event.key === "Enter") saveGoal();
                  if (event.key === "Escape") setEditingGoal(false);
                }}
              />
              <button
                onClick={saveGoal}
                className="px-3 py-2 bg-rose-400 text-white text-sm font-bold rounded-lg hover:bg-rose-500"
              >
                Save
              </button>
              <button
                onClick={() => setEditingGoal(false)}
                className="px-3 py-2 bg-cream-100 text-stone-500 text-sm font-bold rounded-lg hover:bg-cream-200"
              >
                Cancel
              </button>
            </div>
            {goal > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSetGoal(0);
                  setEditingGoal(false);
                }}
                className="text-[10px] font-bold text-stone-400 hover:text-rose-500"
              >
                Clear goal for today
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="w-full h-8 bg-cream-200 rounded-full overflow-hidden mb-2">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  reached ? "bg-mint-400" : "bg-rose-400"
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            {goal > 0 ? (
              <p className="text-sm font-bold text-stone-500 text-center">
                {formatDuration(todayTotal)} / {formatDuration(goal)}
                {reached && (
                  <span className="ml-1.5 rounded bg-mint-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-mint-600">
                    goal reached
                  </span>
                )}
              </p>
            ) : (
              <>
                <p className="text-sm font-bold text-stone-500 text-center">
                  {formatDuration(todayTotal)} focused today
                </p>
                <p className="mt-1 text-xs text-stone-400 text-center">
                  No goal set for today yet.
                </p>
              </>
            )}
          </>
        )}
      </div>

      {/* Mode toggle */}
      <div className="flex bg-cream-100 rounded-xl p-1 mb-3">
        <button
          onClick={() => onModeChange("timer")}
          className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${
            pomoMode === "timer" ? "bg-white text-rose-500 shadow-sm" : "text-stone-400 hover:text-stone-600"
          }`}
        >
          Pomodoro
        </button>
        <button
          onClick={() => onModeChange("stopwatch")}
          className={`flex-1 py-2 text-sm font-bold rounded-lg transition-colors ${
            pomoMode === "stopwatch" ? "bg-white text-amber-600 shadow-sm" : "text-stone-400 hover:text-stone-600"
          }`}
        >
          Stopwatch
        </button>
      </div>

      {/* Menu Grid */}
      <div className="grid grid-cols-2 gap-3">
        {hasActiveTimer ? (
          <button
            onClick={onResume}
            className="col-span-2 py-8 bg-rose-400 hover:bg-rose-500 text-white rounded-2xl shadow-sm transition-all hover:shadow-md flex items-center justify-center gap-4 animate-pulse"
          >
            <svg className="w-10 h-10 fill-white" viewBox="0 0 24 24">
              <polygon points="5,3 19,12 5,21" />
            </svg>
            <span className="text-xl font-bold font-hand text-3xl">Resume</span>
          </button>
        ) : (
          <button
            onClick={onBegin}
            className="col-span-2 py-8 bg-rose-400 hover:bg-rose-500 text-white rounded-2xl shadow-sm transition-all hover:shadow-md flex items-center justify-center gap-4"
          >
            <svg className="w-10 h-10 fill-white" viewBox="0 0 24 24">
              <polygon points="5,3 19,12 5,21" />
            </svg>
            <span className="text-xl font-bold font-hand text-3xl">Start</span>
          </button>
        )}

        <button
          onClick={onLog}
          className="py-5 bg-white border border-cream-200 hover:border-rose-200 hover:bg-rose-50 rounded-2xl transition-all flex flex-col items-center gap-2"
        >
          <svg className="w-6 h-6 text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
          </svg>
          <span className="text-sm font-bold font-hand text-xl text-stone-600">Log session</span>
        </button>

        <button
          onClick={onSummary}
          className="py-5 bg-white border border-cream-200 hover:border-lavender-200 hover:bg-lavender-50 rounded-2xl transition-all flex flex-col items-center gap-2"
        >
          <svg className="w-6 h-6 text-lavender-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" />
          </svg>
          <span className="text-sm font-bold font-hand text-xl text-stone-600">Summary</span>
        </button>
      </div>
    </div>
  );
}
