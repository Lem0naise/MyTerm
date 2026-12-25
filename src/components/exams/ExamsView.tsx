import { useMemo, useState } from "react";
import { examInputToPatch, useExams } from "../../data/useExams";
import { useModules } from "../../data/useModules";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import { navigateToSchedule } from "../../hooks/useHashTab";
import { cx } from "../../lib/cx";
import { formatCompactDuration, formatDuration } from "../../lib/duration";
import { renderLinkedText } from "../../lib/linkify";
import { moduleColor } from "../../lib/moduleColors";
import {
  computeExamCountdowns,
  computeProjectProgress,
  formatShortDate,
  subTaskSpentKey,
  type AggregatedSpent,
} from "../../lib/tasks";
import {
  durationBetweenTimes,
  formatExamTimeRange,
} from "../../lib/timetableStatus";
import type { Exam, Todo } from "../../lib/types";
import { AcademicCapIcon, CaretIcon, PlusIcon } from "../icons";
import { ExamForm, ExamRow } from "../settings/ExamManager";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { RescheduleModal } from "../todos/RescheduleModal";
import { Button } from "../ui/Button";
import { Badge, Card, EmptyState, Spinner } from "../ui/Feedback";
import { PageHeader, PageShell } from "../ui/PageShell";
import { useConfirm } from "../ui/confirmContext";

function daysLeftPill(daysLeft: number): { label: string; className: string } {
  if (daysLeft === 0) {
    return { label: "Today", className: "bg-rose-100 text-rose-600" };
  }
  if (daysLeft === 1) {
    return { label: "Tomorrow", className: "bg-rose-100 text-rose-600" };
  }
  if (daysLeft <= 7) {
    return { label: `${daysLeft}d`, className: "bg-rose-100 text-rose-600" };
  }
  if (daysLeft <= 14) {
    return { label: `${daysLeft}d`, className: "bg-amber-100 text-amber-700" };
  }
  return {
    label: `${daysLeft}d`,
    className: "bg-lavender-100 text-lavender-600",
  };
}

function linkedTodosForExam(exam: Exam, todos: Todo[]): Todo[] {
  return todos.filter(
    (todo) =>
      !todo.completed &&
      (todo.examId === exam._id ||
        (!todo.examId && Boolean(exam.moduleId) && todo.moduleId === exam.moduleId)),
  );
}

function examStepAllocation(linked: Todo[], spent: AggregatedSpent) {
  let plannedMinutes = 0;
  let unscheduledMinutes = 0;
  let unscheduledCount = 0;

  for (const todo of linked) {
    for (const subTask of todo.subTasks ?? []) {
      if (subTask.done) continue;
      const estimate =
        subTask.estimateMinutes && subTask.estimateMinutes > 0
          ? subTask.estimateMinutes
          : 0;
      const spentMinutes =
        spent.bySubTask.get(subTaskSpentKey(todo._id, subTask.id))?.minutes ?? 0;
      const remaining =
        estimate > 0 ? Math.max(0, Math.round(estimate) - spentMinutes) : 0;
      if (subTask.plannedDate) {
        plannedMinutes += remaining;
      } else {
        unscheduledMinutes += remaining;
        unscheduledCount += 1;
      }
    }
  }

  return {
    plannedMinutes: Math.round(plannedMinutes),
    unscheduledMinutes: Math.round(unscheduledMinutes),
    unscheduledCount,
  };
}

export function ExamsView({
  onGoToScheduleDate,
  onGoToSettings,
}: {
  onGoToScheduleDate: (date: string) => void;
  onGoToSettings: () => void;
}) {
  const { exams, loading, actions: examActions } = useExams();
  const { todos } = useTodos({ includeCompleted: false });
  const spent = useAggregatedSpent();
  const { planning } = usePlanning();
  const modules = useModules();
  const today = useTodayLocal();
  const { openCreateTask, openTaskFocus } = useTaskEditor();
  const confirm = useConfirm();

  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pastOpen, setPastOpen] = useState(false);
  const [rescheduleTaskId, setRescheduleTaskId] = useState<string | null>(null);

  const moduleById = useMemo(
    () => new Map(modules.map((mod) => [mod._id, mod])),
    [modules],
  );
  const examById = useMemo(
    () => new Map(exams.map((exam) => [exam._id, exam])),
    [exams],
  );
  const openTodos = useMemo(() => todos ?? [], [todos]);

  const upcomingCountdowns = useMemo(
    () => computeExamCountdowns(exams, openTodos, spent, planning, today),
    [exams, openTodos, spent, planning, today],
  );

  const pastExams = useMemo(
    () =>
      exams
        .filter((exam) => exam.date < today)
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
        ),
    [exams, today],
  );

  const totalRemainingMinutes = useMemo(() => {
    const counted = new Set<string>();
    let total = 0;
    for (const countdown of upcomingCountdowns) {
      const exam = examById.get(countdown.examId);
      if (!exam) continue;
      for (const todo of linkedTodosForExam(exam, openTodos)) {
        if (counted.has(todo._id)) continue;
        counted.add(todo._id);
        total += computeProjectProgress(todo, spent).remainingMinutes ?? 0;
      }
    }
    return Math.round(total);
  }, [upcomingCountdowns, examById, openTodos, spent]);

  const defaultBudget = planning.defaultDailyBudgetMinutes ?? 0;

  const handleDeleteExam = async (exam: Exam) => {
    const ok = await confirm({
      title: "Delete exam?",
      message: `Remove "${exam.title}"? Linked tasks will keep their content but lose this exam link.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (ok) {
      await examActions.remove(exam._id);
      if (editingId === exam._id) setEditingId(null);
    }
  };

  const subtitle =
    upcomingCountdowns.length === 0
      ? pastExams.length > 0
        ? `No upcoming exams · ${pastExams.length} past`
        : "Track exam dates, times, and revision pace"
      : `${upcomingCountdowns.length} upcoming${
          totalRemainingMinutes > 0
            ? ` · ${formatDuration(totalRemainingMinutes)} revision left`
            : ""
        }`;

  return (
    <PageShell width="list">
      <PageHeader
        title="exams"
        subtitle={subtitle}
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              onClick={() => navigateToSchedule({ view: "plan" })}
            >
              Study plan
            </Button>
            <Button
              variant={adding ? "ghost" : "primary"}
              size="md"
              onClick={() => setAdding((prev) => !prev)}
            >
              {adding ? (
                "Close"
              ) : (
                <>
                  <PlusIcon className="h-4 w-4" />
                  New exam
                </>
              )}
            </Button>
          </>
        }
      />

      {adding && (
        <Card className="mb-4">
          <ExamForm
            modules={modules}
            showModuleSelect={modules.length > 0}
            onSubmit={async (input) => Boolean(await examActions.create(input))}
            onCancel={() => setAdding(false)}
          />
        </Card>
      )}

      {loading ? (
        <Spinner />
      ) : upcomingCountdowns.length === 0 ? (
        <Card className="mb-4">
          <EmptyState
            icon={<AcademicCapIcon className="h-12 w-12 text-rose-300" />}
            title="No upcoming exams"
            message="Add your exam dates and times to track revision pace and see them on your timetable."
            action={
              !adding ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setAdding(true)}
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  Add exam
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {upcomingCountdowns.map((countdown) => {
            const exam = examById.get(countdown.examId);
            if (!exam) return null;

            const mod = exam.moduleId ? moduleById.get(exam.moduleId) : undefined;
            const modName = mod?.name ?? exam.moduleName;
            const accent = modName
              ? moduleColor(modName, mod?.color ?? exam.moduleColor)
              : "#c4b5e3";
            const pill = daysLeftPill(countdown.daysLeft);
            const timeRange = formatExamTimeRange(exam.time, exam.endTime);
            const duration = durationBetweenTimes(exam.time, exam.endTime);
            const linked = linkedTodosForExam(exam, openTodos);
            const stepAllocation = examStepAllocation(linked, spent);
            const hasUnscheduledSteps =
              stepAllocation.unscheduledMinutes > 0 ||
              stepAllocation.unscheduledCount > 0;
            const hasPlannedSteps = stepAllocation.plannedMinutes > 0;
            const reschedulableProject = linked.find(
              (todo) => (todo.subTasks ?? []).some((st) => !st.done),
            );
            const overDailyBudget =
              defaultBudget > 0 &&
              countdown.requiredMinutesPerDay > defaultBudget;
            const isEditing = editingId === exam._id;

            if (isEditing) {
              return (
                <Card key={exam._id}>
                  <ExamForm
                    initial={exam}
                    modules={modules}
                    showModuleSelect={modules.length > 0}
                    onSubmit={(input) =>
                      examActions.update(
                        exam._id,
                        examInputToPatch(input, modules.length > 0),
                      )
                    }
                    onCancel={() => setEditingId(null)}
                  />
                </Card>
              );
            }

            const metaParts = [formatShortDate(exam.date)];
            if (timeRange) {
              metaParts.push(
                duration !== null
                  ? `${timeRange} (${formatCompactDuration(duration)})`
                  : timeRange,
              );
            } else {
              metaParts.push("All day");
            }
            if (exam.location) metaParts.push(exam.location);

            return (
              <div
                key={exam._id}
                className="rounded-2xl border border-cream-200 bg-white p-4 shadow-sm"
                style={{ borderLeft: `4px solid ${accent}` }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-stone-700">
                        {exam.title}
                      </h2>
                      {modName && (
                        <Badge tone="lavender" className="max-w-[12rem] truncate">
                          {modName}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-stone-400">
                      {metaParts.join(" · ")}
                    </p>
                  </div>
                  <div className="flex flex-shrink-0 items-center gap-1.5">
                    {countdown.studyDaysLeft !== countdown.daysLeft && (
                      <span className="rounded-md bg-lavender-50 px-2 py-0.5 text-[10px] font-bold text-lavender-600 ring-1 ring-lavender-200">
                        {countdown.studyDaysLeft} study{" "}
                        {countdown.studyDaysLeft === 1 ? "day" : "days"}
                      </span>
                    )}
                    <span
                      className={cx(
                        "rounded-md px-2 py-0.5 text-xs font-bold",
                        pill.className,
                      )}
                    >
                      {pill.label}
                    </span>
                  </div>
                </div>

                {exam.notes && (
                  <p className="mt-2 whitespace-pre-wrap rounded-xl bg-cream-50 px-3 py-2 text-xs leading-relaxed text-stone-600">
                    {renderLinkedText(exam.notes)}
                  </p>
                )}

                <div className="mt-3 rounded-xl border border-cream-200 bg-cream-50/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {countdown.remainingMinutes > 0 ? (
                      <p
                        className={cx(
                          "text-xs",
                          overDailyBudget
                            ? "font-bold text-rose-600"
                            : "font-semibold text-stone-600",
                        )}
                      >
                        {formatDuration(countdown.remainingMinutes)} left · ~
                        {formatDuration(countdown.requiredMinutesPerDay)}/day
                        {overDailyBudget && defaultBudget > 0
                          ? ` (budget ${formatDuration(defaultBudget)}/day)`
                          : ""}
                      </p>
                    ) : linked.length > 0 ? (
                      <p className="text-xs font-semibold text-mint-600">
                        No remaining estimated revision time
                      </p>
                    ) : (
                      <p className="text-xs font-medium text-stone-400">
                        No linked revision tasks or projects yet
                      </p>
                    )}

                    {countdown.behindCount > 0 && (
                      <Badge tone="rose">
                        {countdown.behindCount} behind (
                        {countdown.maxDaysBehind}d)
                      </Badge>
                    )}
                  </div>

                  {(hasPlannedSteps || hasUnscheduledSteps) && (
                    <p
                      className={cx(
                        "mt-1.5 text-[11px] font-bold",
                        hasUnscheduledSteps ? "text-amber-700" : "text-stone-500",
                      )}
                    >
                      {hasPlannedSteps
                        ? `${formatCompactDuration(stepAllocation.plannedMinutes)} planned`
                        : ""}
                      {hasPlannedSteps && hasUnscheduledSteps ? " · " : ""}
                      {hasUnscheduledSteps
                        ? `${formatCompactDuration(stepAllocation.unscheduledMinutes)} unscheduled${
                            stepAllocation.unscheduledCount > 0
                              ? ` (${stepAllocation.unscheduledCount} ${
                                  stepAllocation.unscheduledCount === 1
                                    ? "step"
                                    : "steps"
                                })`
                              : ""
                          }`
                        : ""}
                    </p>
                  )}

                  {linked.length > 0 && (
                    <div className="mt-2.5 space-y-1.5">
                      {linked.map((todo) => {
                        const progress = computeProjectProgress(todo, spent);
                        const progressLabel =
                          progress.progressPercent !== null
                            ? `${progress.progressPercent}%`
                            : null;
                        const timeLabel =
                          progress.estimateMinutes !== null
                            ? `${formatCompactDuration(progress.spentMinutes)} / ${formatCompactDuration(progress.estimateMinutes)}`
                            : progress.spentMinutes > 0
                              ? formatCompactDuration(progress.spentMinutes)
                              : null;

                        return (
                          <button
                            key={todo._id}
                            type="button"
                            onClick={() => openTaskFocus(todo)}
                            className="flex w-full items-center gap-2 rounded-lg border border-cream-200 bg-white px-2.5 py-2 text-left transition-colors hover:border-lavender-200 hover:bg-lavender-50/40"
                          >
                            <span className="min-w-0 flex-1 truncate text-xs font-bold text-stone-700">
                              {todo.title}
                            </span>
                            {progressLabel && (
                              <span className="flex-shrink-0 rounded bg-mint-50 px-1.5 py-0.5 text-[10px] font-bold text-mint-600">
                                {progressLabel}
                              </span>
                            )}
                            {timeLabel && (
                              <span className="flex-shrink-0 text-[10px] font-bold text-stone-400">
                                {timeLabel}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      openCreateTask({
                        title: `${exam.title} revision`,
                        category: "project",
                        examId: exam._id,
                        moduleId: exam.moduleId,
                        dueDate: exam.date,
                      })
                    }
                  >
                    + Revision project
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onGoToScheduleDate(exam.date)}
                  >
                    View in schedule
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      navigateToSchedule({ view: "plan", exam: exam._id })
                    }
                  >
                    Revision plan
                  </Button>
                  {reschedulableProject && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setRescheduleTaskId(reschedulableProject._id)}
                    >
                      Reschedule
                    </Button>
                  )}
                  <div className="ml-auto flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditingId(exam._id)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => void handleDeleteExam(exam)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {planning.blockedRanges.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lavender-200 bg-lavender-50 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-1.5 text-lavender-800">
            <span className="font-bold">Blocked study ranges:</span>
            {planning.blockedRanges.map((range) => (
              <span
                key={range.id}
                className="rounded-md bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-lavender-600 ring-1 ring-lavender-200"
              >
                {range.label || "Blocked"} ({formatShortDate(range.startDate)}–
                {formatShortDate(range.endDate)})
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={onGoToSettings}
            className="flex-shrink-0 text-xs font-bold text-lavender-600 underline-offset-2 hover:underline"
          >
            Edit in Settings
          </button>
        </div>
      )}

      {pastExams.length > 0 && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setPastOpen((prev) => !prev)}
            aria-expanded={pastOpen}
            className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-400 transition-colors hover:text-stone-600"
          >
            <CaretIcon open={pastOpen} className="h-3 w-3" />
            Past exams
            <span className="rounded bg-cream-200 px-1.5 py-0.5 text-[10px] text-stone-500">
              {pastExams.length}
            </span>
          </button>
          {pastOpen && (
            <div className="mt-2.5 space-y-1.5">
              {pastExams.map((exam) => (
                <ExamRow
                  key={exam._id}
                  exam={exam}
                  modules={modules}
                  showModuleSelect={modules.length > 0}
                  onUpdate={examActions.update}
                  onRemove={examActions.remove}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {rescheduleTaskId && (
        <RescheduleModal
          initialTaskId={rescheduleTaskId}
          today={today}
          onClose={() => setRescheduleTaskId(null)}
        />
      )}
    </PageShell>
  );
}
