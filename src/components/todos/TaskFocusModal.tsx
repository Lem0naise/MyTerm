import { useId, useRef, useState } from "react";
import { addDaysLocal } from "../../lib/date";
import { formatDuration } from "../../lib/duration";
import type { PomoSession, SessionUpdatePatch, TaskSpent } from "../../lib/pomo";
import {
  CATEGORY_META,
  ESTIMATE_PRESETS,
  SNOOZE_PRESETS,
  computeProjectProgress,
  effectiveCategory,
  formatDue,
  formatShortDate,
  isFocusToday,
  isSnoozed,
  isSubTaskInMyDay,
  subTaskSpentKey,
  type AggregatedSpent,
} from "../../lib/tasks";
import type { SubTask, SubTaskLink, SubTaskPatch, Todo } from "../../lib/types";
import {
  useDialogFocusTrap,
  useTopmostDialog,
} from "../../hooks/useTopmostDialog";
import { safeLinkUrl } from "../../lib/linkify";
import { Linkify } from "../ui/Linkify";
import { RescheduleModal } from "./RescheduleModal";
import {
  CheckIcon,
  ClockIcon,
  CloseIcon,
  EditIcon,
  ExternalLinkIcon,
  PlayIcon,
  PlusIcon,
  RotateIcon,
  SunIcon,
  TrashIcon,
} from "../icons";

const actionClass =
  "flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-colors";

const SUBTASK_EST_PRESETS = [25, 45, 60, 90, 120];

export function TaskFocusModal({
  todo,
  today,
  spent,
  aggregatedSpent,
  autoFillPlanned = true,
  onClose,
  onToggleDone,
  onEdit,
  onDelete,
  onToggleFocus,
  onSnooze,
  onSubTaskToggle,
  onPatchSubTask,
  onToggleSubTaskFocus,
  onAddSubTask,
  onReorderSubTasks,
  onUpdateSession,
  onProgressChange,
  onStartPomo,
  onStartSubTaskPomo,
  onEstimateChange,
}: {
  todo: Todo;
  today: string;
  spent?: TaskSpent;
  aggregatedSpent?: AggregatedSpent;
  autoFillPlanned?: boolean;
  onClose: () => void;
  onToggleDone: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleFocus: () => void;
  onSnooze: (until?: string) => void;
  onSubTaskToggle: (subTaskId: string) => void;
  onPatchSubTask?: (subTaskId: string, patch: SubTaskPatch) => void;
  onToggleSubTaskFocus?: (subTask: SubTask) => void;
  onAddSubTask?: (
    title: string,
    estimateMinutes?: number,
    plannedDate?: string,
    links?: SubTaskLink[],
  ) => void;
  onReorderSubTasks?: (nextSubTasks: SubTask[]) => void;
  onUpdateSession?: (id: string, patch: SessionUpdatePatch) => Promise<void> | void;
  onProgressChange: (value: number) => void;
  onStartPomo?: () => void;
  onStartSubTaskPomo?: (subTask: SubTask) => void;
  onEstimateChange?: (minutes: number | null) => void;
}) {
  const [showSnooze, setShowSnooze] = useState(false);
  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);
  const [newStepTitle, setNewStepTitle] = useState("");
  const [newStepEst, setNewStepEst] = useState("");
  const [newStepDate, setNewStepDate] = useState("");
  const [showNewStepLink, setShowNewStepLink] = useState(false);
  const [newStepLinkLabel, setNewStepLinkLabel] = useState("");
  const [newStepLinkUrl, setNewStepLinkUrl] = useState("");
  const [showAllSessions, setShowAllSessions] = useState(false);
  const [showReschedule, setShowReschedule] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const category = effectiveCategory(todo);
  const meta = CATEGORY_META[category];
  const isProject = category === "project";
  const subTasks = todo.subTasks ?? [];
  const hasSteps = subTasks.length > 0;
  const hasIncompleteSteps = subTasks.some((s) => !s.done);
  const progress = computeProjectProgress(todo, aggregatedSpent);
  const progressPct = progress.progressPercent ?? 0;
  const focused = isFocusToday(todo, today);
  const snoozed = !todo.completed && isSnoozed(todo, today);
  const due = todo.dueDate ? formatDue(todo.dueDate) : null;
  const spentMinutes = progress.spentMinutes || (spent?.minutes ?? 0);
  const estimate = progress.estimateMinutes ?? todo.estimateMinutes ?? null;
  const estimateRatio =
    estimate && estimate > 0 ? spentMinutes / estimate : 0;
  const overEstimate = estimateRatio > 1;
  const readyToComplete = !todo.completed && progress.allStepsDone;

  const sessions = spent?.sessions ?? [];
  const visibleSessions = showAllSessions ? sessions : sessions.slice(0, 6);

  const titleId = useId();
  useDialogFocusTrap(panelRef);
  useTopmostDialog(onClose);

  const handleAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newStepTitle.trim();
    if (!trimmed || !onAddSubTask) return;
    const est = Number(newStepEst);
    const linkUrl = newStepLinkUrl.trim();
    const linkLabel = newStepLinkLabel.trim();
    const links: SubTaskLink[] | undefined = linkUrl
      ? [linkLabel ? { label: linkLabel, url: linkUrl } : { url: linkUrl }]
      : undefined;
    onAddSubTask(
      trimmed,
      newStepEst.trim() && Number.isFinite(est) && est > 0 ? est : undefined,
      newStepDate || undefined,
      links,
    );
    setNewStepTitle("");
    setNewStepEst("");
    setNewStepDate("");
    setNewStepLinkLabel("");
    setNewStepLinkUrl("");
    setShowNewStepLink(false);
  };

  const handleMoveSubTask = (index: number, dir: -1 | 1) => {
    if (!onReorderSubTasks) return;
    const target = index + dir;
    if (target < 0 || target >= subTasks.length) return;
    const next = [...subTasks];
    [next[index], next[target]] = [next[target], next[index]];
    onReorderSubTasks(next);
  };

  const handleDeleteSubTask = (subTaskId: string) => {
    if (!onReorderSubTasks) return;
    onReorderSubTasks(subTasks.filter((s) => s.id !== subTaskId));
    if (expandedSubId === subTaskId) setExpandedSubId(null);
  };

  return (
    <>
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
        aria-labelledby={titleId}
        onWheel={(e) => e.stopPropagation()}
        className="focus-modal-in relative z-10 flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-cream-200 bg-cream shadow-2xl outline-none sm:h-auto sm:max-h-[88vh] sm:w-[min(56rem,94vw)] sm:rounded-3xl"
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
              {(todo.examTitle || todo.examDate) && (
                <span className="max-w-[14rem] truncate rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800">
                  Exam{todo.examTitle ? `: ${todo.examTitle}` : ""}
                  {todo.examDate ? ` · ${formatShortDate(todo.examDate)}` : ""}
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
              id={titleId}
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
          {readyToComplete && (
            <button
              type="button"
              onClick={onToggleDone}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-mint-300 bg-mint-500 px-4 py-3 text-left text-white shadow-sm transition-colors hover:bg-mint-600"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/20">
                  <CheckIcon className="h-4 w-4 text-white" />
                </span>
                <div>
                  <p className="text-sm font-bold">
                    All steps done — Complete project
                  </p>
                  <p className="text-[11px] font-medium text-mint-50">
                    {progress.completedSteps}/{progress.totalSteps} steps finished
                    {spentMinutes > 0 ? ` · ${formatDuration(spentMinutes)} logged` : ""}
                  </p>
                </div>
              </div>
              <span className="rounded-xl bg-white/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">
                Complete
              </span>
            </button>
          )}

          <section>
            <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Effort & Progress
            </h3>
            <div className="space-y-3 rounded-xl border border-cream-200 bg-white p-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="min-w-0">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Estimated
                  </p>
                  <p className="text-sm font-bold text-stone-700">
                    {estimate ? formatDuration(estimate) : "No estimate yet"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Spent
                  </p>
                  <p className="text-sm font-bold text-stone-700">
                    {spentMinutes > 0
                      ? formatDuration(spentMinutes)
                      : "Nothing yet"}
                  </p>
                </div>
                {(isProject || hasSteps) && (
                  <div className="min-w-0">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-stone-400">
                      Progress
                    </p>
                    <p className="text-sm font-bold text-rose-500">
                      {progressPct}%
                      {hasSteps
                        ? ` (${progress.completedSteps}/${progress.totalSteps} steps)`
                        : ""}
                    </p>
                  </div>
                )}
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
                      : `${Math.round(estimateRatio * 100)}% of estimate · ${formatDuration(Math.max(0, estimate - spentMinutes))} left`}
                  </p>
                </div>
              ) : (
                <p className="text-[10px] font-medium text-stone-400">
                  Set an estimate on steps or the task to track remaining effort.
                </p>
              )}

              {onEstimateChange && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-cream-100 pt-2">
                  <span className="mr-0.5 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Task est
                  </span>
                  {ESTIMATE_PRESETS.map((preset) => {
                    const active =
                      todo.estimateMinutes !== undefined &&
                      Math.abs(todo.estimateMinutes - preset.minutes) < 1;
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
                  {todo.estimateMinutes !== undefined && (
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
              <p className="rounded-xl border border-dashed border-cream-200 px-4 py-4 text-center text-xs font-medium text-stone-400">
                No notes yet. Use Edit to add details.
              </p>
            )}
          </section>

          {(isProject || hasSteps) && (
            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
                  Steps {hasSteps ? `(${progress.completedSteps}/${progress.totalSteps})` : ""}
                </h3>
                <div className="flex items-center gap-1.5">
                  {!todo.completed && hasIncompleteSteps && (
                    <button
                      type="button"
                      onClick={() => setShowReschedule(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-500 transition-colors hover:bg-rose-100 hover:text-rose-600"
                    >
                      <RotateIcon className="h-3 w-3" />
                      Reschedule
                    </button>
                  )}
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs font-bold ${
                      progress.allStepsDone
                        ? "bg-mint-100 text-mint-600"
                        : "bg-rose-100 text-rose-500"
                    }`}
                  >
                    {progressPct}%
                  </span>
                </div>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-rose-100">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    progress.allStepsDone ? "bg-mint-500" : "bg-rose-400"
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {hasSteps ? (
                <div className="mt-3 space-y-1.5">
                  {subTasks.map((subTask, index) => {
                    const subSpent =
                      aggregatedSpent?.bySubTask.get(
                        subTaskSpentKey(todo._id, subTask.id),
                      )?.minutes ??
                      spent?.bySubTask.get(subTask.id)?.minutes ??
                      0;
                    const inMyDay = isSubTaskInMyDay(
                      todo,
                      subTask,
                      today,
                      autoFillPlanned,
                    );
                    return (
                      <SubTaskWorkspaceRow
                        key={subTask.id}
                        subTask={subTask}
                        index={index}
                        total={subTasks.length}
                        today={today}
                        spentMinutes={subSpent}
                        inMyDay={inMyDay}
                        expanded={expandedSubId === subTask.id}
                        onToggleExpand={() =>
                          setExpandedSubId((prev) =>
                            prev === subTask.id ? null : subTask.id,
                          )
                        }
                        onToggleDone={() =>
                          onPatchSubTask
                            ? onPatchSubTask(subTask.id, { done: !subTask.done })
                            : onSubTaskToggle(subTask.id)
                        }
                        onToggleFocus={
                          onToggleSubTaskFocus
                            ? () => onToggleSubTaskFocus(subTask)
                            : undefined
                        }
                        onStartPomo={
                          onStartSubTaskPomo
                            ? () => onStartSubTaskPomo(subTask)
                            : undefined
                        }
                        onMove={
                          onReorderSubTasks
                            ? (dir) => handleMoveSubTask(index, dir)
                            : undefined
                        }
                        onSavePatch={
                          onPatchSubTask
                            ? (patch) => onPatchSubTask(subTask.id, patch)
                            : undefined
                        }
                        onDelete={
                          onReorderSubTasks
                            ? () => handleDeleteSubTask(subTask.id)
                            : undefined
                        }
                      />
                    );
                  })}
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
                    Drag to set progress, or add steps below.
                  </p>
                </div>
              )}

              {onAddSubTask && (
                <form
                  onSubmit={handleAddStep}
                  className="mt-3 space-y-1.5 rounded-xl border border-dashed border-rose-200 bg-white/80 p-2.5"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newStepTitle}
                      onChange={(e) => setNewStepTitle(e.target.value)}
                      placeholder="+ Add step…"
                      aria-label="New step title"
                      className="min-w-0 flex-1 rounded-lg border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 placeholder-stone-300 focus:border-rose-300 focus:outline-none focus:ring-1 focus:ring-rose-300"
                    />
                    <button
                      type="submit"
                      disabled={!newStepTitle.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-400 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-rose-500 disabled:bg-stone-200 disabled:text-stone-400"
                    >
                      <PlusIcon className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1 text-[10px] font-bold text-stone-400">
                      <span>Est</span>
                      <input
                        type="number"
                        min={0}
                        step={5}
                        value={newStepEst}
                        onChange={(e) => setNewStepEst(e.target.value)}
                        placeholder="min"
                        className="w-16 rounded-md border border-cream-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-stone-600 focus:border-rose-300 focus:outline-none"
                      />
                      <span>m</span>
                    </label>
                    <label className="flex items-center gap-1 text-[10px] font-bold text-stone-400">
                      <span>Plan</span>
                      <input
                        type="date"
                        value={newStepDate}
                        onChange={(e) => setNewStepDate(e.target.value)}
                        className="rounded-md border border-cream-200 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-stone-600 focus:border-rose-300 focus:outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewStepLink((open) => !open)}
                      aria-expanded={showNewStepLink}
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                        showNewStepLink || newStepLinkUrl.trim()
                          ? "border-lavender-300 bg-lavender-100 text-lavender-600"
                          : "border-lavender-200/70 bg-lavender-50 text-lavender-600 hover:bg-lavender-100"
                      }`}
                    >
                      <ExternalLinkIcon className="h-2.5 w-2.5" />
                      <span>{showNewStepLink ? "Hide link" : "+ Link"}</span>
                    </button>
                  </div>
                  {showNewStepLink && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <input
                        type="text"
                        value={newStepLinkLabel}
                        onChange={(e) => setNewStepLinkLabel(e.target.value)}
                        placeholder="Label (optional)"
                        aria-label="New step link label"
                        className="w-28 rounded-md border border-cream-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 placeholder-stone-300 focus:border-lavender-300 focus:outline-none"
                      />
                      <input
                        type="text"
                        value={newStepLinkUrl}
                        onChange={(e) => setNewStepLinkUrl(e.target.value)}
                        placeholder="https://…"
                        aria-label="New step link URL"
                        className="min-w-[140px] flex-1 rounded-md border border-cream-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 placeholder-stone-300 focus:border-lavender-300 focus:outline-none"
                      />
                    </div>
                  )}
                </form>
              )}
            </section>
          )}

          {sessions.length > 0 && (
            <section>
              <div className="mb-1.5 flex items-center justify-between">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Recent sessions ({sessions.length})
                </h3>
                {sessions.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSessions((v) => !v)}
                    className="text-[10px] font-bold text-lavender-600 hover:underline"
                  >
                    {showAllSessions
                      ? "Show fewer"
                      : `Show all ${sessions.length}`}
                  </button>
                )}
              </div>
              <div className="space-y-1.5 rounded-xl border border-cream-200 bg-white p-3">
                {visibleSessions.map((session) => (
                  <SessionAttributionRow
                    key={session._id}
                    session={session}
                    subTasks={subTasks}
                    onUpdateSession={onUpdateSession}
                  />
                ))}
              </div>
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
                  : readyToComplete
                    ? "bg-mint-500 text-white shadow-md ring-2 ring-mint-300 hover:bg-mint-600"
                    : "bg-mint-500 text-white shadow-sm hover:bg-mint-600"
              }`}
            >
              {todo.completed ? <RotateIcon /> : <CheckIcon />}
              {todo.completed
                ? "Reopen"
                : readyToComplete
                  ? "Complete project"
                  : "Mark done"}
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

            {!todo.completed && (
              <button
                type="button"
                onClick={() => setShowSnooze((open) => !open)}
                aria-expanded={showSnooze}
                className={`${actionClass} bg-lavender-50 text-lavender-600 hover:bg-lavender-100`}
              >
                <ClockIcon />
                Snooze
              </button>
            )}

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

    {showReschedule && (
      <RescheduleModal
        initialTaskId={todo._id}
        today={today}
        onClose={() => setShowReschedule(false)}
      />
    )}
    </>
  );
}

function SubTaskWorkspaceRow({
  subTask,
  index,
  total,
  today,
  spentMinutes,
  inMyDay,
  expanded,
  onToggleExpand,
  onToggleDone,
  onToggleFocus,
  onStartPomo,
  onMove,
  onSavePatch,
  onDelete,
}: {
  subTask: SubTask;
  index: number;
  total: number;
  today: string;
  spentMinutes: number;
  inMyDay: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggleDone: () => void;
  onToggleFocus?: () => void;
  onStartPomo?: () => void;
  onMove?: (dir: -1 | 1) => void;
  onSavePatch?: (patch: SubTaskPatch) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(subTask.title);
  const [est, setEst] = useState(
    subTask.estimateMinutes ? String(subTask.estimateMinutes) : "",
  );
  const [plannedDate, setPlannedDate] = useState(subTask.plannedDate ?? "");
  const [plannedStartTime, setPlannedStartTime] = useState(
    subTask.plannedStartTime ?? "",
  );
  const [notes, setNotes] = useState(subTask.notes ?? "");
  const [links, setLinks] = useState<SubTaskLink[]>(subTask.links ?? []);
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");

  const handleOpenToggle = () => {
    if (!expanded) {
      setTitle(subTask.title);
      setEst(subTask.estimateMinutes ? String(subTask.estimateMinutes) : "");
      setPlannedDate(subTask.plannedDate ?? "");
      setPlannedStartTime(subTask.plannedStartTime ?? "");
      setNotes(subTask.notes ?? "");
      setLinks(subTask.links ?? []);
      setNewLinkLabel("");
      setNewLinkUrl("");
    }
    onToggleExpand();
  };

  const handleAddLink = () => {
    const url = newLinkUrl.trim();
    if (!url) return;
    setLinks((prev) => [
      ...prev,
      { label: newLinkLabel.trim() || undefined, url },
    ]);
    setNewLinkLabel("");
    setNewLinkUrl("");
  };

  const handleSave = () => {
    if (!onSavePatch) return;
    const trimmedTitle = title.trim();
    const parsedEst = Number(est);
    const pendingUrl = newLinkUrl.trim();
    const finalLinks = pendingUrl
      ? [...links, { label: newLinkLabel.trim() || undefined, url: pendingUrl }]
      : links;
    onSavePatch({
      title: trimmedTitle || subTask.title,
      estimateMinutes:
        est.trim() && Number.isFinite(parsedEst) && parsedEst > 0
          ? Math.round(parsedEst)
          : null,
      plannedDate: plannedDate.trim() || null,
      plannedStartTime: plannedDate.trim()
        ? plannedStartTime.trim() || null
        : null,
      notes: notes.trim() || null,
      links: finalLinks.length > 0 ? finalLinks : null,
    });
    setNewLinkLabel("");
    setNewLinkUrl("");
    onToggleExpand();
  };

  const estMin = subTask.estimateMinutes;
  const hasEffort = spentMinutes > 0 || Boolean(estMin && estMin > 0);
  const dateState = subTask.plannedDate
    ? subTask.plannedDate < today && !subTask.done
      ? "overdue"
      : subTask.plannedDate === today
        ? "today"
        : "future"
    : null;

  return (
    <div
      className={`rounded-xl border transition-colors ${
        expanded
          ? "border-rose-200 bg-white shadow-xs"
          : "border-cream-200 bg-white/90 hover:border-rose-100"
      }`}
    >
      <div className="flex flex-wrap items-start gap-2 px-3 py-2 sm:flex-nowrap">
        <button
          type="button"
          onClick={onToggleDone}
          aria-label={
            subTask.done
              ? `Mark ${subTask.title} incomplete`
              : `Mark ${subTask.title} complete`
          }
          className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border transition-colors ${
            subTask.done
              ? "border-mint-500 bg-mint-500"
              : "border-stone-300 bg-white hover:border-mint-400"
          }`}
        >
          {subTask.done && <CheckIcon className="h-3 w-3 text-white" />}
        </button>

        <div
          onClick={
            onSavePatch
              ? (e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest("a, button, input, textarea, select")) return;
                  handleOpenToggle();
                }
              : undefined
          }
          className={`min-w-[10rem] flex-1 ${onSavePatch ? "cursor-pointer" : ""}`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {onSavePatch ? (
              <button
                type="button"
                onClick={handleOpenToggle}
                aria-expanded={expanded}
                className={`text-left text-sm font-semibold transition-colors hover:text-lavender-600 ${
                  subTask.done ? "text-stone-400 line-through" : "text-stone-700"
                }`}
              >
                {subTask.title}
              </button>
            ) : (
              <span
                className={`text-sm font-semibold ${
                  subTask.done ? "text-stone-400 line-through" : "text-stone-700"
                }`}
              >
                {subTask.title}
              </span>
            )}
            {hasEffort && (
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  estMin && spentMinutes > estMin
                    ? "bg-amber-100 text-amber-700"
                    : spentMinutes > 0
                      ? "bg-mint-50 text-mint-600"
                      : "bg-stone-100 text-stone-500"
                }`}
              >
                {estMin && estMin > 0
                  ? spentMinutes > 0
                    ? `${formatDuration(spentMinutes)} / ${formatDuration(estMin)}`
                    : formatDuration(estMin)
                  : formatDuration(spentMinutes)}
              </span>
            )}
            {subTask.plannedDate && dateState && (
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  dateState === "overdue"
                    ? "bg-rose-100 text-rose-600"
                    : dateState === "today"
                      ? "bg-amber-100 text-amber-700"
                      : "bg-stone-100 text-stone-500"
                }`}
              >
                {dateState === "today"
                  ? "Today"
                  : formatShortDate(subTask.plannedDate)}
              </span>
            )}
            {subTask.plannedStartTime && (
              <span className="inline-flex items-center gap-1 rounded bg-mint-100 px-1.5 py-0.5 text-[10px] font-bold text-mint-600">
                <ClockIcon className="h-3 w-3" />
                {subTask.plannedStartTime}
              </span>
            )}
          </div>

          {!expanded && subTask.notes && (
            <p className="mt-1 line-clamp-2 text-[11px] font-medium text-stone-500">
              <Linkify text={subTask.notes} />
            </p>
          )}

          {!expanded && subTask.links && subTask.links.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {subTask.links.map((link, i) => {
                const href = safeLinkUrl(link.url);
                if (!href) return null;
                return (
                  <a
                    key={`${link.url}-${i}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-[14rem] items-center gap-1 rounded-md bg-lavender-50 px-1.5 py-0.5 text-[10px] font-bold text-lavender-600 transition-colors hover:bg-lavender-100"
                  >
                    <ExternalLinkIcon className="h-2.5 w-2.5 flex-shrink-0" />
                    <span className="truncate">{link.label || link.url}</span>
                  </a>
                );
              })}
            </div>
          )}
        </div>

        <div className="ml-auto flex flex-shrink-0 items-center gap-1">
          {onToggleFocus && !subTask.done && (
            <button
              type="button"
              onClick={onToggleFocus}
              title={inMyDay ? "Remove from My Day" : "Add to My Day"}
              aria-label={
                inMyDay
                  ? `Remove ${subTask.title} from My Day`
                  : `Add ${subTask.title} to My Day`
              }
              aria-pressed={inMyDay}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                inMyDay
                  ? "border-amber-300 bg-amber-100 text-amber-700 hover:bg-amber-200/80"
                  : "border-amber-200/90 bg-amber-50/80 text-amber-700 hover:border-amber-300 hover:bg-amber-100"
              }`}
            >
              <SunIcon filled={inMyDay} className="h-3.5 w-3.5 text-amber-500" />
              <span>My Day</span>
            </button>
          )}
          {onStartPomo && !subTask.done && (
            <button
              type="button"
              onClick={onStartPomo}
              title="Start focus for this step"
              aria-label={`Start focus for ${subTask.title}`}
              className="rounded-lg border border-rose-200/70 bg-rose-50/80 p-1.5 text-rose-500 transition-colors hover:bg-rose-100 hover:text-rose-600"
            >
              <PlayIcon className="h-3.5 w-3.5" />
            </button>
          )}
          {onMove && (
            <div className="flex flex-col px-0.5">
              <button
                type="button"
                onClick={() => onMove(-1)}
                disabled={index === 0}
                aria-label={`Move ${subTask.title} up`}
                className="text-[9px] leading-none text-stone-400 hover:text-stone-600 disabled:opacity-25"
              >
                ▲
              </button>
              <button
                type="button"
                onClick={() => onMove(1)}
                disabled={index === total - 1}
                aria-label={`Move ${subTask.title} down`}
                className="text-[9px] leading-none text-stone-400 hover:text-stone-600 disabled:opacity-25"
              >
                ▼
              </button>
            </div>
          )}
          {onSavePatch && (
            <button
              type="button"
              onClick={handleOpenToggle}
              aria-expanded={expanded}
              title={expanded ? "Close step editor" : "Edit step details, notes & links"}
              aria-label={
                expanded
                  ? `Close editor for ${subTask.title}`
                  : `Edit details for ${subTask.title}`
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                expanded
                  ? "border-lavender-300 bg-lavender-100 text-lavender-600"
                  : "border-cream-200 bg-cream-100 text-stone-600 hover:border-lavender-200 hover:bg-lavender-50 hover:text-lavender-600"
              }`}
            >
              <EditIcon className="h-3.5 w-3.5" />
              <span>{expanded ? "Close" : "Edit"}</span>
            </button>
          )}
        </div>
      </div>

      {expanded && onSavePatch && (
        <div className="space-y-3 border-t border-cream-100 bg-cream-50/60 px-3 py-3">
          <div>
            <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-stone-400">
              Step title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 focus:border-rose-300 focus:outline-none focus:ring-1 focus:ring-rose-300"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-stone-400">
                Estimate (minutes)
              </label>
              <input
                type="number"
                min={0}
                step={5}
                value={est}
                onChange={(e) => setEst(e.target.value)}
                placeholder="Minutes"
                className="w-full rounded-lg border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 focus:border-rose-300 focus:outline-none focus:ring-1 focus:ring-rose-300"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {SUBTASK_EST_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setEst(String(m))}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                      est === String(m)
                        ? "bg-rose-100 text-rose-600"
                        : "bg-white text-stone-500 border border-cream-200 hover:bg-cream-100"
                    }`}
                  >
                    {m}m
                  </button>
                ))}
                {est && (
                  <button
                    type="button"
                    onClick={() => setEst("")}
                    className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-500 hover:bg-rose-100"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-stone-400">
                Planned date
              </label>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={plannedDate}
                  onChange={(e) => setPlannedDate(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 focus:border-rose-300 focus:outline-none focus:ring-1 focus:ring-rose-300"
                />
                {plannedDate && (
                  <button
                    type="button"
                    onClick={() => setPlannedDate("")}
                    className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-500 hover:bg-rose-100"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="mt-2">
                <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-stone-400">
                  Start time
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="time"
                    value={plannedStartTime}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (next && !plannedDate.trim()) setPlannedDate(today);
                      setPlannedStartTime(next);
                    }}
                    className="min-w-0 flex-1 rounded-lg border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 focus:border-rose-300 focus:outline-none focus:ring-1 focus:ring-rose-300"
                  />
                  {plannedStartTime && (
                    <button
                      type="button"
                      onClick={() => setPlannedStartTime("")}
                      className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-500 hover:bg-rose-100"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[9px] font-bold uppercase tracking-wider text-stone-400">
              Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="What's left, key ideas, page numbers…"
              className="w-full resize-none rounded-lg border border-cream-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 placeholder-stone-300 focus:border-rose-300 focus:outline-none focus:ring-1 focus:ring-rose-300"
            />
          </div>

          <div>
            <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-stone-400">
              Resource links
            </p>
            {links.length > 0 && (
              <div className="mb-1.5 space-y-1">
                {links.map((link, i) => {
                  const href = safeLinkUrl(link.url);
                  return (
                    <div
                      key={`${link.url}-${i}`}
                      className="flex items-center gap-2 rounded-lg border border-cream-200 bg-white px-2 py-1 text-xs"
                    >
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-w-0 flex-1 items-center gap-1 font-semibold text-lavender-600 hover:underline"
                        >
                          <ExternalLinkIcon className="h-3 w-3 flex-shrink-0" />
                          <span className="truncate">{link.label || link.url}</span>
                        </a>
                      ) : (
                        <span className="min-w-0 flex-1 truncate font-medium text-stone-500">
                          {link.label || link.url}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setLinks((prev) => prev.filter((_, idx) => idx !== i))
                        }
                        aria-label="Remove link"
                        className="text-stone-300 hover:text-rose-500"
                      >
                        <CloseIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex flex-wrap gap-1.5">
              <input
                type="text"
                value={newLinkLabel}
                onChange={(e) => setNewLinkLabel(e.target.value)}
                placeholder="Label (optional)"
                className="w-28 rounded-lg border border-cream-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 placeholder-stone-300 focus:border-lavender-300 focus:outline-none"
              />
              <input
                type="text"
                value={newLinkUrl}
                onChange={(e) => setNewLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddLink();
                  }
                }}
                placeholder="https://…"
                className="min-w-[140px] flex-1 rounded-lg border border-cream-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 placeholder-stone-300 focus:border-lavender-300 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddLink}
                disabled={!newLinkUrl.trim()}
                className="rounded-lg bg-lavender-100 px-2.5 py-1 text-[10px] font-bold text-lavender-600 hover:bg-lavender-200 disabled:opacity-40"
              >
                Add link
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {onDelete ? (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-500 transition-colors hover:bg-rose-100"
              >
                <TrashIcon className="h-3 w-3" />
                Delete step
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={onToggleExpand}
                className="rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-stone-500 hover:bg-cream-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="rounded-lg bg-rose-400 px-3 py-1.5 text-[10px] font-bold text-white shadow-xs transition-colors hover:bg-rose-500"
              >
                Save step
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SessionAttributionRow({
  session,
  subTasks,
  onUpdateSession,
}: {
  session: PomoSession;
  subTasks: SubTask[];
  onUpdateSession?: (id: string, patch: SessionUpdatePatch) => Promise<void> | void;
}) {
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(session.notes ?? "");

  const handleSubTaskChange = (nextSubTaskId: string) => {
    if (!onUpdateSession) return;
    if (!nextSubTaskId) {
      void onUpdateSession(session._id, { subTaskId: null, subTaskName: null });
      return;
    }
    const found = subTasks.find((s) => s.id === nextSubTaskId);
    void onUpdateSession(session._id, {
      subTaskId: nextSubTaskId,
      subTaskName: found?.title ?? null,
    });
  };

  const handleSaveNote = async () => {
    if (!onUpdateSession) return;
    await onUpdateSession(session._id, { notes: noteDraft.trim() || null });
    setEditingNote(false);
  };

  return (
    <div className="rounded-lg border border-cream-100 bg-cream-50/40 px-2.5 py-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-stone-500">
          {formatShortDate(session.date)}
        </span>
        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-stone-600">
          {formatDuration(session.minutes)}
        </span>

        {onUpdateSession && subTasks.length > 0 ? (
          <select
            value={session.subTaskId ?? ""}
            onChange={(e) => handleSubTaskChange(e.target.value)}
            aria-label="Assign session to step"
            className="max-w-[12rem] rounded-md border border-cream-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-lavender-600 focus:border-lavender-300 focus:outline-none"
          >
            <option value="">Unassigned</option>
            {subTasks.map((st) => (
              <option key={st.id} value={st.id}>
                {st.title}
              </option>
            ))}
          </select>
        ) : (
          <span className="max-w-[12rem] truncate rounded bg-lavender-50 px-1.5 py-0.5 text-[10px] font-bold text-lavender-600">
            {session.subTaskName || "Unassigned"}
          </span>
        )}

        {onUpdateSession && !editingNote && (
          <button
            type="button"
            onClick={() => {
              setNoteDraft(session.notes ?? "");
              setEditingNote(true);
            }}
            className="ml-auto text-[10px] font-bold text-stone-400 hover:text-stone-600"
          >
            {session.notes ? "Edit note" : "+ Note"}
          </button>
        )}
      </div>

      {editingNote && onUpdateSession ? (
        <div className="mt-1.5 flex gap-1.5">
          <input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSaveNote();
              } else if (e.key === "Escape") {
                setEditingNote(false);
              }
            }}
            placeholder="What you did / what's left…"
            className="min-w-0 flex-1 rounded-md border border-cream-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 focus:border-rose-300 focus:outline-none"
            autoFocus
          />
          <button
            type="button"
            onClick={() => void handleSaveNote()}
            className="rounded-md bg-rose-400 px-2 py-1 text-[10px] font-bold text-white hover:bg-rose-500"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setEditingNote(false)}
            className="rounded-md px-2 py-1 text-[10px] font-bold text-stone-400 hover:bg-cream-200"
          >
            Cancel
          </button>
        </div>
      ) : (
        session.notes && (
          <p className="mt-1 text-[11px] font-medium text-stone-500">
            {session.notes}
          </p>
        )
      )}
    </div>
  );
}
