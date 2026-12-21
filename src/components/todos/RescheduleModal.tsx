import { useMemo, useState } from "react";
import { useToast } from "../../data/toastContext";
import { useExams } from "../../data/useExams";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { formatDuration } from "../../lib/duration";
import {
  formatShortDate,
  planReschedule,
  type RescheduleMove,
} from "../../lib/tasks";
import type { Exam, Todo } from "../../lib/types";
import { AlertIcon } from "../icons";
import { Button } from "../ui/Button";
import { Field, SegmentedControl, Select, TextInput } from "../ui/Field";
import { Modal } from "../ui/Modal";

type RescheduleScope = "behind_only" | "all_incomplete";

function deriveDeadline(todo: Todo | undefined, exams: Exam[]): string {
  if (!todo) return "";
  if (todo.examId) {
    const exam = exams.find((item) => item._id === todo.examId);
    if (exam?.date) return exam.date;
  }
  if (todo.examDate) return todo.examDate;
  return todo.dueDate ?? "";
}

export function RescheduleModal({
  initialTaskId,
  today,
  onClose,
}: {
  initialTaskId?: string;
  today: string;
  onClose: () => void;
}) {
  const { todos, actions } = useTodos({ includeCompleted: false });
  const spent = useAggregatedSpent();
  const { planning } = usePlanning();
  const { exams } = useExams();
  const { push } = useToast();

  const [selectedTaskId, setSelectedTaskId] = useState(initialTaskId ?? "");
  const [scope, setScope] = useState<RescheduleScope>(
    initialTaskId ? "all_incomplete" : "behind_only",
  );
  const [startDate, setStartDate] = useState(today);
  const [deadlineOverride, setDeadlineOverride] = useState<string | null>(null);
  const [budgetOverride, setBudgetOverride] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const pendingTodos = useMemo(() => todos ?? [], [todos]);
  const selectableTodos = useMemo(
    () =>
      pendingTodos.filter((todo) =>
        (todo.subTasks ?? []).some((st) => !st.done),
      ),
    [pendingTodos],
  );
  const selectedTodo = useMemo(
    () => pendingTodos.find((todo) => todo._id === selectedTaskId),
    [pendingTodos, selectedTaskId],
  );

  const deadlineDate =
    deadlineOverride ??
    (selectedTaskId ? deriveDeadline(selectedTodo, exams) : "");

  const defaultBudget =
    planning.defaultDailyBudgetMinutes && planning.defaultDailyBudgetMinutes > 0
      ? planning.defaultDailyBudgetMinutes
      : 120;
  const dailyBudgetInput = budgetOverride ?? String(defaultBudget);
  const parsedBudget = Number(dailyBudgetInput);
  const dailyBudgetMinutes =
    Number.isFinite(parsedBudget) && parsedBudget > 0
      ? Math.round(parsedBudget)
      : defaultBudget;

  // When the user edits the budget inside the modal, treat it as a what-if
  // override across every day rather than letting stored defaults mask it.
  const effectivePlanning = useMemo(
    () =>
      budgetOverride !== null
        ? {
            ...planning,
            defaultDailyBudgetMinutes: dailyBudgetMinutes,
            dailyBudgets: [],
          }
        : planning,
    [budgetOverride, planning, dailyBudgetMinutes],
  );

  const plan = useMemo(
    () =>
      planReschedule({
        todos: pendingTodos,
        spent,
        today,
        startDate: startDate || today,
        taskId: selectedTaskId || undefined,
        scope,
        deadlineDate: deadlineDate || undefined,
        dailyBudgetMinutes,
        planning: effectivePlanning,
      }),
    [
      pendingTodos,
      spent,
      today,
      startDate,
      selectedTaskId,
      scope,
      deadlineDate,
      dailyBudgetMinutes,
      effectivePlanning,
    ],
  );

  const groupedMoves = useMemo(() => {
    const groups = new Map<string, RescheduleMove[]>();
    for (const move of plan.moves) {
      const bucket = groups.get(move.toDate);
      if (bucket) bucket.push(move);
      else groups.set(move.toDate, [move]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [plan.moves]);

  const handleTaskChange = (nextId: string) => {
    setSelectedTaskId(nextId);
    setScope(nextId ? "all_incomplete" : "behind_only");
    setDeadlineOverride(null);
  };

  const handleApply = async () => {
    if (plan.moves.length === 0 || saving) return;
    setSaving(true);
    try {
      await actions.applyReschedule(
        plan.moves.map((move) => ({
          id: move.id,
          subTaskId: move.subTaskId,
          plannedDate: move.toDate,
        })),
      );
      push(
        `Rescheduled ${plan.moves.length} step${plan.moves.length === 1 ? "" : "s"}`,
        "success",
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const activeBlockedCount = planning.blockedRanges.filter(
    (range) => range.endDate >= (startDate || today),
  ).length;

  return (
    <Modal
      onClose={onClose}
      title="auto-reschedule"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={plan.moves.length === 0 || saving}
            onClick={() => void handleApply()}
          >
            {saving
              ? "Applying…"
              : `Apply reschedule (${plan.moves.length})`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Project">
            <Select
              value={selectedTaskId}
              onChange={(event) => handleTaskChange(event.target.value)}
            >
              <option value="">All behind-schedule projects</option>
              {selectableTodos.map((todo) => (
                <option key={todo._id} value={todo._id}>
                  {todo.title}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Scope">
            <SegmentedControl<RescheduleScope>
              value={scope}
              onChange={setScope}
              tone="rose"
              label="Reschedule scope"
              options={[
                { value: "behind_only", label: "Behind only" },
                { value: "all_incomplete", label: "All incomplete" },
              ]}
            />
          </Field>

          <Field label="Start date">
            <TextInput
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </Field>

          <Field
            label="Deadline (optional)"
            hint={
              deadlineDate ? (
                <button
                  type="button"
                  onClick={() => setDeadlineOverride("")}
                  className="text-rose-500 hover:underline"
                >
                  Clear
                </button>
              ) : undefined
            }
          >
            <TextInput
              type="date"
              value={deadlineDate}
              onChange={(event) => setDeadlineOverride(event.target.value)}
            />
          </Field>

          <Field label="Daily budget (minutes)">
            <TextInput
              type="number"
              min={15}
              max={960}
              step={15}
              value={dailyBudgetInput}
              onChange={(event) => setBudgetOverride(event.target.value)}
            />
          </Field>

          {activeBlockedCount > 0 && (
            <div className="flex items-end pb-1.5">
              <span className="inline-flex items-center rounded-lg bg-lavender-50 px-2.5 py-1.5 text-[11px] font-bold text-lavender-600 ring-1 ring-lavender-200">
                Skipping {activeBlockedCount} blocked{" "}
                {activeBlockedCount === 1 ? "range" : "ranges"}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cream-200 bg-white px-3 py-2.5 text-xs font-bold text-stone-600">
          <span>
            {plan.moves.length} step{plan.moves.length === 1 ? "" : "s"} to move
          </span>
          <span className="text-stone-300">·</span>
          <span>{formatDuration(plan.totalMinutesScheduled)} total</span>
          {plan.unchangedCount > 0 && (
            <>
              <span className="text-stone-300">·</span>
              <span className="text-stone-400">
                {plan.unchangedCount} unchanged
              </span>
            </>
          )}
          {plan.availableStudyDays > 0 && (
            <>
              <span className="text-stone-300">·</span>
              <span className="text-stone-400">
                {plan.availableStudyDays} study{" "}
                {plan.availableStudyDays === 1 ? "day" : "days"}
              </span>
            </>
          )}
        </div>

        {plan.overCapacity && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-600">
            <AlertIcon className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-500" />
            <p>
              Over daily budget by {formatDuration(plan.deficitMinutes)} — needs
              ~{formatDuration(plan.requiredMinutesPerDay)}/day before deadline.
            </p>
          </div>
        )}

        <div className="max-h-72 overflow-y-auto rounded-xl border border-cream-200 bg-white p-2">
          {plan.moves.length === 0 ? (
            <p className="py-8 text-center text-xs font-semibold text-stone-400">
              Everything is already scheduled cleanly.
            </p>
          ) : (
            <div className="space-y-3 p-1">
              {groupedMoves.map(([date, moves]) => {
                const dayMinutes = moves.reduce((sum, m) => sum + m.minutes, 0);
                return (
                  <div key={date}>
                    <div className="mb-1 flex items-center justify-between px-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-lavender-600">
                        {formatShortDate(date)}
                        {date === today ? " · Today" : ""}
                      </span>
                      <span className="text-[10px] font-bold text-stone-400">
                        {formatDuration(dayMinutes)}
                      </span>
                    </div>
                    <div className="space-y-1">
                      {moves.map((move) => (
                        <div
                          key={`${move.id}:${move.subTaskId}`}
                          className="flex flex-wrap items-center gap-2 rounded-lg border border-cream-100 bg-cream-50/60 px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-stone-700">
                              <span className="text-stone-400">
                                {move.taskTitle} →{" "}
                              </span>
                              {move.subTaskTitle}
                            </p>
                          </div>
                          <span className="flex-shrink-0 text-[10px] font-bold text-stone-400">
                            {move.fromDate
                              ? `was ${formatShortDate(move.fromDate)}`
                              : "unscheduled"}{" "}
                            → {formatShortDate(move.toDate)}
                          </span>
                          <span className="flex-shrink-0 rounded bg-lavender-100 px-1.5 py-0.5 text-[10px] font-bold text-lavender-600">
                            {move.minutes}m
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
