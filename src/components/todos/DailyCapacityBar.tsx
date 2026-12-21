import { useMemo, useState } from "react";
import { usePreferences } from "../../data/preferencesStore";
import { useToast } from "../../data/toastContext";
import { useDailyGoal } from "../../data/useDailyGoal";
import { usePlanning } from "../../data/usePlanning";
import { cx } from "../../lib/cx";
import { formatDuration } from "../../lib/duration";
import {
  computeProjectProgress,
  subTaskSpentKey,
  type AggregatedSpent,
  type MyDayEntry,
} from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import { Button } from "../ui/Button";

const BUDGET_PRESETS = [60, 90, 120, 180, 240];

export function DailyCapacityBar({
  entries,
  spent,
  today,
  classMinutesToday = 0,
  compact = false,
}: {
  entries: MyDayEntry<Todo>[];
  spent: AggregatedSpent;
  today: string;
  classMinutesToday?: number;
  compact?: boolean;
}) {
  const { planning, actions: planningActions } = usePlanning();
  const { goal, setGoal } = useDailyGoal(today);
  const prefs = usePreferences();
  const { push } = useToast();
  const [editing, setEditing] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");

  const { plannedRemainingMinutes, unestimatedCount } = useMemo(() => {
    let remaining = 0;
    let unestimated = 0;
    for (const entry of entries) {
      if (entry.kind === "subtask") {
        const est = entry.subTask.estimateMinutes;
        if (est && est > 0) {
          const subSpent =
            spent.bySubTask.get(subTaskSpentKey(entry.taskId, entry.subTaskId))
              ?.minutes ?? 0;
          remaining += Math.max(0, est - subSpent);
        } else {
          unestimated += 1;
        }
      } else {
        const prog = computeProjectProgress(entry.todo, spent);
        if (prog.remainingMinutes !== null) {
          remaining += prog.remainingMinutes;
        } else {
          unestimated += 1;
        }
      }
    }
    return { plannedRemainingMinutes: remaining, unestimatedCount: unestimated };
  }, [entries, spent]);

  const budgetMinutes = goal;
  const overMinutes =
    budgetMinutes > 0 ? Math.max(0, plannedRemainingMinutes - budgetMinutes) : 0;
  const ratio =
    budgetMinutes > 0 ? plannedRemainingMinutes / budgetMinutes : 0;
  const fillPct = budgetMinutes > 0 ? Math.min(100, Math.round(ratio * 100)) : 0;
  const barColor =
    ratio > 1 ? "bg-rose-400" : ratio >= 0.85 ? "bg-amber-400" : "bg-mint-400";

  const pomoWork = prefs.pomo.work > 0 ? prefs.pomo.work : 25;
  const estPomos =
    plannedRemainingMinutes > 0
      ? Math.max(1, Math.round(plannedRemainingMinutes / pomoWork))
      : 0;

  const todayBlocked = useMemo(
    () =>
      planning.blockedRanges.find(
        (range) => today >= range.startDate && today <= range.endDate,
      ),
    [planning.blockedRanges, today],
  );

  const openEditor = () => {
    setBudgetInput(budgetMinutes > 0 ? String(budgetMinutes) : "");
    setEditing(true);
  };

  const parsedBudget = () => {
    const n = Number(budgetInput);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  };

  const handleSaveToday = () => {
    const mins = parsedBudget();
    setGoal(mins);
    setEditing(false);
    push(mins > 0 ? `Today's budget set to ${formatDuration(mins)}` : "Today's budget cleared");
  };

  const handleSaveDefault = async () => {
    const mins = parsedBudget();
    const ok = await planningActions.update({
      defaultDailyBudgetMinutes: mins > 0 ? mins : null,
    });
    if (ok) {
      setEditing(false);
      push(
        mins > 0
          ? `Default daily budget set to ${formatDuration(mins)}`
          : "Default daily budget cleared",
      );
    }
  };

  const handleClear = () => {
    setGoal(0);
    setBudgetInput("");
    setEditing(false);
    push("Today's budget cleared");
  };

  return (
    <div
      className={cx(
        "border-b border-amber-100 bg-white/60",
        compact ? "rounded-lg border px-2 py-1.5" : "px-3 py-2",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[11px] font-bold text-stone-600">
          <span>
            {formatDuration(plannedRemainingMinutes)}
            {budgetMinutes > 0 && (
              <span className="text-stone-400">
                {" "}
                / {formatDuration(budgetMinutes)}
              </span>
            )}
          </span>
          {plannedRemainingMinutes > 0 && (
            <span className="text-[10px] font-semibold text-stone-400">
              ~{estPomos} {estPomos === 1 ? "pomo" : "pomos"}
            </span>
          )}
          {unestimatedCount > 0 && (
            <span className="text-[10px] font-semibold text-stone-400">
              +{unestimatedCount} unestimated
            </span>
          )}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {overMinutes > 0 && (
            <span className="rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
              {formatDuration(overMinutes)} over budget
            </span>
          )}
          {classMinutesToday > 0 && (
            <span className="rounded-md bg-lavender-100 px-1.5 py-0.5 text-[10px] font-bold text-lavender-600">
              {formatDuration(classMinutesToday)} classes
            </span>
          )}
          {todayBlocked && (
            <span className="rounded-md bg-lavender-50 px-1.5 py-0.5 text-[10px] font-bold text-lavender-600 ring-1 ring-lavender-200">
              Blocked · {todayBlocked.label}
            </span>
          )}
          <button
            type="button"
            onClick={() => (editing ? setEditing(false) : openEditor())}
            className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 transition-colors hover:bg-amber-100 hover:text-amber-700"
          >
            {editing ? "Close" : budgetMinutes > 0 ? "Edit budget" : "Set budget"}
          </button>
        </div>
      </div>

      {budgetMinutes > 0 && (
        <div
          className={cx(
            "w-full overflow-hidden rounded-full bg-amber-100/80",
            compact ? "mt-1 h-1.5" : "mt-1.5 h-2",
          )}
        >
          <div
            className={cx("h-full rounded-full transition-all duration-300", barColor)}
            style={{ width: `${fillPct}%` }}
          />
        </div>
      )}

      {editing && (
        <div className="mt-2 space-y-2 rounded-xl border border-amber-200/80 bg-cream-50 p-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {BUDGET_PRESETS.map((preset) => {
              const active = Number(budgetInput) === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBudgetInput(String(preset))}
                  className={cx(
                    "rounded-lg px-2 py-1 text-[10px] font-bold transition-colors",
                    active
                      ? "bg-amber-400 text-white"
                      : "bg-white text-stone-600 ring-1 ring-cream-200 hover:bg-amber-50",
                  )}
                >
                  {preset}m
                </button>
              );
            })}
            <label className="ml-auto flex items-center gap-1 text-[10px] font-bold text-stone-400">
              <input
                type="number"
                min={0}
                max={960}
                step={15}
                value={budgetInput}
                onChange={(event) => setBudgetInput(event.target.value)}
                placeholder="min"
                aria-label="Daily budget in minutes"
                className="w-16 rounded-lg border border-cream-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700 focus:border-amber-300 focus:outline-none focus:ring-1 focus:ring-amber-300"
              />
              <span>min</span>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {budgetMinutes > 0 && (
              <Button variant="ghost" size="sm" onClick={handleClear}>
                Clear
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => void handleSaveDefault()}>
              Save as default
            </Button>
            <Button variant="amber" size="sm" onClick={handleSaveToday}>
              Save for today
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
