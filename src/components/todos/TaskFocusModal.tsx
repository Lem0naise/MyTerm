import { useEffect, useRef, useState } from "react";
import { addDaysLocal } from "../../lib/date";
import { formatDuration } from "../../lib/duration";
import type { TaskSpent } from "../../lib/pomo";
import {
  CATEGORY_META,
  ESTIMATE_PRESETS,
  SNOOZE_PRESETS,
  computeProgress,
  effectiveCategory,
  formatDue,
  formatShortDate,
  isFocusToday,
  isSnoozed,
} from "../../lib/tasks";
import type { Todo } from "../../lib/types";
import { Linkify } from "../ui/Linkify";
import {
  CheckIcon,
  ClockIcon,
  CloseIcon,
  EditIcon,
  PlayIcon,
  RotateIcon,
  SunIcon,
  TrashIcon,
} from "../icons";

const actionClass =
  "flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-colors";

export function TaskFocusModal({
  todo,
  today,
  spent,
  onClose,
  onToggleDone,
  onEdit,
  onDelete,
  onToggleFocus,
  onSnooze,
  onSubTaskToggle,
  onProgressChange,
  onStartPomo,
  onEstimateChange,
}: {
  todo: Todo;
  today: string;
  spent?: TaskSpent;
  onClose: () => void;
  onToggleDone: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleFocus: () => void;
  onSnooze: (until?: string) => void;
  onSubTaskToggle: (subTaskId: string) => void;
  onProgressChange: (value: number) => void;
  onStartPomo?: () => void;
  onEstimateChange?: (minutes: number | null) => void;
}) {
  const [showSnooze, setShowSnooze] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const category = effectiveCategory(todo);
  const meta = CATEGORY_META[category];
  const isProject = category === "project";
  const progress = computeProgress(todo) ?? 0;
  const focused = isFocusToday(todo, today);
  const snoozed = !todo.completed && isSnoozed(todo, today);
  const due = todo.dueDate ? formatDue(todo.dueDate) : null;
  const spentMinutes = spent?.minutes ?? 0;
  const estimate = todo.estimateMinutes;
  const estimateRatio =
    estimate && estimate > 0 ? spentMinutes / estimate : 0;
  const overEstimate = estimateRatio > 1;

  // Mount-only: lock the page and move focus into the dialog. Escape is wired
  // separately so typing/range updates don't re-focus the panel.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
      <div
        aria-hidden="true"
        className="focus-modal-backdrop absolute inset-0 touch-none bg-stone-900/40 backdrop-blur-sm"
        onClick={onClose}
        onWheel={(e) => e.stopPropagation()}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-focus-title"
        onWheel={(e) => e.stopPropagation()}
        className="focus-modal-in relative z-10 flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-cream-200 bg-cream shadow-2xl outline-none sm:h-auto sm:max-h-[85vh] sm:w-[min(56rem,92vw)] sm:rounded-3xl"
      >
        <div className="flex flex-shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${meta.bg} ${meta.color}`}
              >
                {meta.label}
              </span>
              {todo.moduleName && (
                <span className="max-w-[12rem] truncate rounded bg-lavender-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-lavender-600">
                  {todo.moduleName}
                </span>
              )}
              {todo.linkedEventTitle && (
                <span className="max-w-[12rem] truncate rounded bg-cream-200 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-stone-600">
                  {todo.linkedEventTitle}
                </span>
              )}
              {todo.highPriority && !todo.completed && (
                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-600">
                  priority
                </span>
              )}
              {focused && !todo.completed && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700">
                  today
                </span>
              )}
            </div>
            <h2
              id="task-focus-title"
              className={`break-words font-hand text-3xl leading-tight ${
                todo.completed ? "text-stone-400 line-through" : "text-stone-800"
              }`}
            >
              {todo.title}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold">
              {due && (
                <span
                  className={
                    due.overdue
                      ? "text-rose-500"
                      : due.today
                        ? "text-amber-600"
                        : "text-stone-400"
                  }
                >
                  Due {due.text}
                </span>
              )}
              {snoozed && todo.snoozedUntil && (
                <span className="text-lavender-500">
                  Snoozed until {formatShortDate(todo.snoozedUntil)}
                </span>
              )}
              {todo.sourceOccurrenceDate && (
                <span className="text-stone-400">
                  Catch-up for {formatShortDate(todo.sourceOccurrenceDate)}
                </span>
              )}
              {todo.completed && <span className="text-mint-600">Completed</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task"
            className="flex-shrink-0 rounded-xl p-2 text-stone-400 transition-colors hover:bg-cream-100 hover:text-stone-600"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-2 sm:px-6">
          <section>
            <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Effort
            </h3>
            <div className="space-y-3 rounded-xl border border-cream-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Estimated
                  </p>
                  <p className="text-sm font-bold text-stone-700">
                    {estimate
                      ? formatDuration(estimate)
                      : "No estimate yet"}
                  </p>
                </div>
                <div className="min-w-0 text-right">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Spent
                  </p>
                  <p className="text-sm font-bold text-stone-700">
                    {spentMinutes > 0
                      ? formatDuration(spentMinutes)
                      : "Nothing yet"}
                  </p>
                </div>
              </div>

              {estimate ? (
                <div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-cream-200">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        overEstimate ? "bg-amber-400" : "bg-mint-400"
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round(estimateRatio * 100))}%`,
                      }}
                    />
                  </div>
                  <p
                    className={`mt-1 text-[10px] font-bold ${
                      overEstimate ? "text-amber-600" : "text-stone-400"
                    }`}
                  >
                    {overEstimate
                      ? `${formatDuration(spentMinutes - estimate)} over estimate`
                      : `${Math.round(estimateRatio * 100)}% of estimate`}
                  </p>
                </div>
              ) : (
                <p className="text-[10px] font-medium text-stone-400">
                  Set an estimate to see how much is left.
                </p>
              )}

              {onEstimateChange && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-cream-100 pt-2">
                  <span className="mr-0.5 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Set
                  </span>
                  {ESTIMATE_PRESETS.map((preset) => {
                    const active =
                      estimate !== undefined &&
                      Math.abs(estimate - preset.minutes) < 1;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          onEstimateChange(active ? null : preset.minutes)
                        }
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold transition-colors ${
                          active
                            ? "bg-rose-100 text-rose-600"
                            : "bg-cream-100 text-stone-500 hover:bg-cream-200"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  {estimate !== undefined && (
                    <button
                      type="button"
                      onClick={() => onEstimateChange(null)}
                      className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-500 transition-colors hover:bg-rose-100"
                    >
                      Clear
                    </button>
                  )}
                </div>
              )}

              {spent && spent.sessions.length > 0 && (
                <div className="border-t border-cream-100 pt-2">
                  <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Recent sessions
                  </p>
                  <div className="space-y-0.5">
                    {spent.sessions.slice(0, 4).map((session) => (
                      <div
                        key={session._id}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="min-w-0 truncate font-medium text-stone-500">
                          {formatShortDate(session.date)}
                          {session.topic ? ` · ${session.topic}` : ""}
                        </span>
                        <span className="flex-shrink-0 font-bold text-stone-600">
                          {formatDuration(session.minutes)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section>
            <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Notes
            </h3>
            {todo.description ? (
              <div className="whitespace-pre-wrap break-words rounded-xl border border-cream-200 bg-white p-4 text-sm font-medium leading-relaxed text-stone-600">
                <Linkify text={todo.description} />
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-cream-200 px-4 py-6 text-center text-xs font-medium text-stone-400">
                No notes yet. Use Edit to add details.
              </p>
            )}
          </section>

          {isProject && (
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
                  Progress
                </h3>
                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-xs font-bold text-rose-500">
                  {progress}%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-rose-100">
                <div
                  className="h-full rounded-full bg-rose-400 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>

              {todo.subTasks && todo.subTasks.length > 0 ? (
                <div className="mt-3 space-y-1">
                  {todo.subTasks.map((subTask) => (
                    <button
                      key={subTask.id}
                      type="button"
                      onClick={() => onSubTaskToggle(subTask.id)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-white"
                    >
                      <span
                        className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border ${
                          subTask.done
                            ? "border-rose-400 bg-rose-400"
                            : "border-stone-300 bg-white"
                        }`}
                      >
                        {subTask.done && <CheckIcon className="h-3 w-3 text-white" />}
                      </span>
                      <span
                        className={`text-sm ${
                          subTask.done
                            ? "text-stone-400 line-through"
                            : "text-stone-700"
                        }`}
                      >
                        {subTask.title}
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="mt-3">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={todo.manualProgress ?? 0}
                    onChange={(e) => onProgressChange(Number(e.target.value))}
                    aria-label="Manual progress"
                    className="w-full accent-rose-400"
                  />
                  <p className="mt-1 text-[10px] font-medium text-stone-400">
                    Drag to set progress
                  </p>
                </div>
              )}
            </section>
          )}
        </div>

        <div className="flex-shrink-0 border-t border-cream-100 bg-cream px-4 py-3 sm:px-5">
          {showSnooze && (
            <div className="flex flex-wrap items-center gap-1.5 pb-3">
              <span className="mr-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                Snooze until
              </span>
              {SNOOZE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    onSnooze(addDaysLocal(today, preset.days));
                    setShowSnooze(false);
                  }}
                  className="rounded-lg bg-lavender-50 px-2 py-1 text-[10px] font-bold text-lavender-600 transition-colors hover:bg-lavender-100"
                >
                  {preset.label}
                </button>
              ))}
              {snoozed && (
                <button
                  type="button"
                  onClick={() => {
                    onSnooze(undefined);
                    setShowSnooze(false);
                  }}
                  className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-500 transition-colors hover:bg-rose-100"
                >
                  Clear
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleDone}
              className={`${actionClass} ${
                todo.completed
                  ? "bg-stone-100 text-stone-600 hover:bg-stone-200"
                  : "bg-mint-500 text-white shadow-sm hover:bg-mint-600"
              }`}
            >
              {todo.completed ? <RotateIcon /> : <CheckIcon />}
              {todo.completed ? "Reopen" : "Mark done"}
            </button>

            {onStartPomo && !todo.completed && (
              <button
                type="button"
                onClick={onStartPomo}
                className={`${actionClass} bg-rose-50 text-rose-500 hover:bg-rose-100`}
              >
                <PlayIcon />
                Pomo
              </button>
            )}

            {!todo.completed && (
              <button
                type="button"
                onClick={onToggleFocus}
                className={`${actionClass} ${
                  focused
                    ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
                    : "bg-cream-100 text-stone-500 hover:bg-cream-200"
                }`}
              >
                <SunIcon filled={focused} />
                My Day
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSnooze((open) => !open)}
              aria-expanded={showSnooze}
              className={`${actionClass} bg-lavender-50 text-lavender-600 hover:bg-lavender-100`}
            >
              <ClockIcon />
              Snooze
            </button>

            <button
              type="button"
              onClick={onEdit}
              className={`${actionClass} bg-cream-100 text-stone-500 hover:bg-cream-200`}
            >
              <EditIcon />
              Edit
            </button>

            <button
              type="button"
              onClick={onDelete}
              className={`${actionClass} ml-auto bg-rose-50 text-rose-500 hover:bg-rose-100`}
            >
              <TrashIcon />
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
