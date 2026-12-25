import { useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "../../data/toastContext";
import { useExams } from "../../data/useExams";
import { useModules } from "../../data/useModules";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { useTodos } from "../../data/useTodos";
import { cx } from "../../lib/cx";
import { addDaysLocal } from "../../lib/date";
import { formatCompactDuration, formatDuration } from "../../lib/duration";
import { moduleColor } from "../../lib/moduleColors";
import {
  buildStudyPlanDays,
  computeBehindSchedule,
  computeDefaultPlanHorizon,
  formatShortDate,
  selectUnscheduledSubTasks,
  type PlannedWorkItem,
  type StudyPlanDay,
} from "../../lib/tasks";
import type { Exam, Todo } from "../../lib/types";
import {
  AlertIcon,
  CalendarIcon,
  ChevronDownIcon,
  PlusIcon,
} from "../icons";
import type { StartableTask } from "../pomo/startForTask";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { RescheduleModal } from "../todos/RescheduleModal";
import { Button } from "../ui/Button";
import { Badge, EmptyState, Spinner } from "../ui/Feedback";
import { ExamScheduleCard } from "./ExamScheduleCard";
import { PlannedStepCard } from "./PlannedStepCard";

export interface StudyPlanViewProps {
  todayStr: string;
  initialExamId?: string | null;
  initialModuleId?: string | null;
  onSelectDate?: (date: string) => void;
  onSelectExam?: (exam: Exam) => void;
  onStartPomo?: (task: StartableTask) => void;
}

type HorizonMode = "2w" | "exams" | "30d";

const BUDGET_PRESETS = [60, 90, 120, 180];

function formatDayHeading(dateStr: string): string {
  return new Date(dateStr + "T12:00:00").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function diffDays(startDate: string, endDate: string): number {
  return Math.round(
    (new Date(endDate + "T12:00:00").getTime() -
      new Date(startDate + "T12:00:00").getTime()) /
      86400000,
  );
}

function resolveItemColor(
  item: PlannedWorkItem,
  moduleColorById: Map<string, string>,
): string | undefined {
  if (item.moduleId && moduleColorById.has(item.moduleId)) {
    return moduleColorById.get(item.moduleId);
  }
  if (item.moduleName) return moduleColor(item.moduleName);
  return undefined;
}

function scrollToPlanDay(date: string) {
  const el = document.getElementById(`plan-day-${date}`);
  el?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function StudyPlanView({
  todayStr,
  initialExamId,
  initialModuleId,
  onSelectDate,
  onSelectExam,
  onStartPomo,
}: StudyPlanViewProps) {
  const { todos, loading, actions: todoActions } = useTodos({
    includeCompleted: true,
  });
  const { exams } = useExams();
  const modules = useModules();
  const spent = useAggregatedSpent();
  const { planning, actions: planningActions } = usePlanning();
  const { openTaskFocus } = useTaskEditor();
  const { push } = useToast();

  const [examFilter, setExamFilter] = useState<string | null>(
    initialExamId ?? null,
  );
  const [moduleFilter, setModuleFilter] = useState<string | null>(
    initialModuleId ?? null,
  );
  const [prevInitial, setPrevInitial] = useState({
    examId: initialExamId ?? null,
    moduleId: initialModuleId ?? null,
  });

  if (
    prevInitial.examId !== (initialExamId ?? null) ||
    prevInitial.moduleId !== (initialModuleId ?? null)
  ) {
    setPrevInitial({
      examId: initialExamId ?? null,
      moduleId: initialModuleId ?? null,
    });
    if (initialExamId) {
      setExamFilter(initialExamId);
      setModuleFilter(null);
    } else if (initialModuleId) {
      setExamFilter(null);
      setModuleFilter(initialModuleId);
    } else {
      setExamFilter(null);
      setModuleFilter(null);
    }
  }

  const [horizon, setHorizon] = useState<HorizonMode>("exams");
  const [hideEmptyOverride, setHideEmptyOverride] = useState<boolean | null>(
    null,
  );
  const [unscheduledOpen, setUnscheduledOpen] = useState(false);
  const [editingBudgetDate, setEditingBudgetDate] = useState<string | null>(
    null,
  );
  const [budgetInput, setBudgetInput] = useState("");
  const [assignOpenDate, setAssignOpenDate] = useState<string | null>(null);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const pendingJumpDateRef = useRef<string | null>(null);

  const allTodos = useMemo(() => todos ?? [], [todos]);
  const pendingTodos = useMemo(
    () => allTodos.filter((t) => !t.completed),
    [allTodos],
  );
  const todoById = useMemo(() => {
    const map = new Map<string, Todo>();
    for (const todo of allTodos) map.set(todo._id, todo);
    return map;
  }, [allTodos]);

  const moduleColorById = useMemo(() => {
    const map = new Map<string, string>();
    for (const mod of modules) {
      map.set(mod._id, moduleColor(mod.name, mod.color));
    }
    return map;
  }, [modules]);

  const examById = useMemo(() => {
    const map = new Map<string, Exam>();
    for (const exam of exams) map.set(exam._id, exam);
    return map;
  }, [exams]);

  const upcomingExams = useMemo(
    () =>
      exams
        .filter((exam) => exam.date >= todayStr)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
        ),
    [exams, todayStr],
  );

  const filterModules = useMemo(() => {
    const examModuleIds = new Set(
      upcomingExams.map((exam) => exam.moduleId).filter(Boolean),
    );
    return modules.filter(
      (mod) => !examModuleIds.has(mod._id) || mod._id === moduleFilter,
    );
  }, [modules, upcomingExams, moduleFilter]);

  const { startDate, endDate } = useMemo(() => {
    if (horizon === "2w") {
      return { startDate: todayStr, endDate: addDaysLocal(todayStr, 13) };
    }
    if (horizon === "30d") {
      return { startDate: todayStr, endDate: addDaysLocal(todayStr, 29) };
    }
    return computeDefaultPlanHorizon(exams, allTodos, todayStr);
  }, [horizon, todayStr, exams, allTodos]);

  const horizonLengthDays = diffDays(startDate, endDate) + 1;
  const hideEmpty = hideEmptyOverride ?? horizonLengthDays > 21;

  const days = useMemo(
    () =>
      buildStudyPlanDays({
        startDate,
        endDate,
        todos: allTodos,
        exams,
        spent,
        planning,
        today: todayStr,
        filterExamId: examFilter ?? undefined,
        filterModuleId: moduleFilter ?? undefined,
      }),
    [
      startDate,
      endDate,
      allTodos,
      exams,
      spent,
      planning,
      todayStr,
      examFilter,
      moduleFilter,
    ],
  );

  const unscheduled = useMemo(
    () =>
      selectUnscheduledSubTasks(pendingTodos, spent, todayStr, {
        examId: examFilter ?? undefined,
        moduleId: moduleFilter ?? undefined,
        exams,
      }),
    [pendingTodos, spent, todayStr, examFilter, moduleFilter, exams],
  );

  const behind = useMemo(
    () => computeBehindSchedule(pendingTodos, todayStr),
    [pendingTodos, todayStr],
  );

  const totalPlannedMinutes = useMemo(
    () => days.reduce((sum, day) => sum + day.plannedMinutes, 0),
    [days],
  );
  const totalUnestimatedCount = useMemo(
    () => days.reduce((sum, day) => sum + day.unestimatedCount, 0),
    [days],
  );

  const visibleDays = useMemo(() => {
    if (!hideEmpty) return days;
    return days.filter(
      (day) =>
        day.isToday ||
        day.exams.length > 0 ||
        day.isBlocked ||
        day.items.length > 0,
    );
  }, [days, hideEmpty]);

  const hiddenCount = days.length - visibleDays.length;
  const isFiltered = Boolean(examFilter || moduleFilter);
  const tomorrow = addDaysLocal(todayStr, 1);

  useEffect(() => {
    if (!pendingJumpDateRef.current) return;
    const target = pendingJumpDateRef.current;
    const el = document.getElementById(`plan-day-${target}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      pendingJumpDateRef.current = null;
    }
  }, [visibleDays, horizon]);

  const handleJumpToExam = (exam: Exam) => {
    if (exam.date < startDate || exam.date > endDate) {
      pendingJumpDateRef.current = exam.date;
      setHorizon("exams");
      return;
    }
    scrollToPlanDay(exam.date);
  };

  const handleAssignStep = async (
    item: PlannedWorkItem,
    plannedDate: string,
  ) => {
    if (!item.subTaskId) return;
    await todoActions.patchSubTask(item.taskId, item.subTaskId, {
      plannedDate,
    });
    push(`Scheduled for ${formatShortDate(plannedDate)}`, "success");
  };

  const openBudgetEditor = (day: StudyPlanDay) => {
    if (editingBudgetDate === day.date) {
      setEditingBudgetDate(null);
      return;
    }
    setEditingBudgetDate(day.date);
    setBudgetInput(day.budgetMinutes > 0 ? String(day.budgetMinutes) : "");
  };

  const handleSaveBudget = async (date: string) => {
    const parsed = Number(budgetInput);
    const minutes =
      Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
    const ok = await planningActions.setDailyBudget(date, minutes);
    if (ok) {
      setEditingBudgetDate(null);
      push(
        minutes !== null
          ? `Budget for ${formatShortDate(date)} set to ${formatDuration(minutes)}`
          : `Budget override cleared for ${formatShortDate(date)}`,
      );
    }
  };

  const handleResetBudget = async (date: string) => {
    const ok = await planningActions.setDailyBudget(date, null);
    if (ok) {
      setEditingBudgetDate(null);
      push(`Budget reset for ${formatShortDate(date)}`);
    }
  };

  const handleToggleDone = (item: PlannedWorkItem) => {
    if (item.kind === "subtask" && item.subTaskId) {
      void todoActions.patchSubTask(item.taskId, item.subTaskId, {
        done: !item.done,
      });
    } else {
      void todoActions.complete(item.taskId, !item.done);
    }
  };

  const handleOpenProject = (item: PlannedWorkItem) => {
    const todo = todoById.get(item.taskId);
    if (todo) openTaskFocus(todo);
  };

  const handleStartPomoItem = (item: PlannedWorkItem) => {
    if (!onStartPomo) return;
    onStartPomo({
      _id: item.taskId,
      title: item.parentTitle ?? item.title,
      moduleName: item.moduleName,
      subTaskId: item.subTaskId,
      subTaskName: item.kind === "subtask" ? item.title : undefined,
    });
  };

  const handleToggleMyDay = (item: PlannedWorkItem) => {
    if (item.inMyDay) {
      void todoActions.setFocus(item.taskId, undefined, {
        subTaskId: item.subTaskId,
        dismissDate: todayStr,
      });
    } else {
      void todoActions.setFocus(item.taskId, todayStr, {
        subTaskId: item.subTaskId,
      });
    }
  };

  const handleShiftDay = (item: PlannedWorkItem, delta: -1 | 1) => {
    const nextDate = addDaysLocal(item.date, delta);
    if (item.kind === "subtask" && item.subTaskId) {
      void todoActions.patchSubTask(item.taskId, item.subTaskId, {
        plannedDate: nextDate,
      });
    } else {
      void todoActions.update(item.taskId, { dueDate: nextDate });
    }
    push(`Moved to ${formatShortDate(nextDate)}`);
  };

  const handleChangeDate = (item: PlannedWorkItem, nextDate: string | null) => {
    if (item.kind === "subtask" && item.subTaskId) {
      void todoActions.patchSubTask(item.taskId, item.subTaskId, {
        plannedDate: nextDate,
        ...(nextDate === null ? { plannedStartTime: null } : {}),
      });
      push(
        nextDate
          ? `Moved to ${formatShortDate(nextDate)}`
          : "Step unscheduled",
      );
    } else {
      void todoActions.update(item.taskId, { dueDate: nextDate });
    }
  };

  const handleChangeStartTime = (
    item: PlannedWorkItem,
    nextTime: string | null,
  ) => {
    if (item.kind === "subtask" && item.subTaskId) {
      void todoActions.patchSubTask(item.taskId, item.subTaskId, {
        plannedStartTime: nextTime,
      });
    }
  };

  const initialRescheduleTaskId = useMemo(() => {
    if (!isFiltered || behind.groups.length === 0) return undefined;
    const examById = new Map(exams.map((exam) => [exam._id, exam]));
    const activeExam = examFilter ? examById.get(examFilter) : undefined;
    const match = behind.groups.find((group) => {
      const todo = todoById.get(group.taskId);
      if (!todo) return false;
      if (examFilter) {
        return (
          todo.examId === examFilter ||
          (!todo.examId &&
            Boolean(activeExam?.moduleId) &&
            todo.moduleId === activeExam?.moduleId)
        );
      }
      return Boolean(moduleFilter) && todo.moduleId === moduleFilter;
    });
    return match?.taskId;
  }, [isFiltered, behind.groups, exams, examFilter, moduleFilter, todoById]);

  if (loading && !todos) {
    return <Spinner />;
  }

  return (
    <div className="space-y-4 pb-8">
      {/* Top Control & Summary Bar */}
      <div className="space-y-3 rounded-2xl border border-cream-200 bg-white p-3.5 shadow-sm">
        {/* Row 1: Filter pills + Horizon selector */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setExamFilter(null);
                setModuleFilter(null);
              }}
              aria-pressed={!isFiltered}
              className={cx(
                "rounded-lg px-2.5 py-1 text-xs font-bold transition-colors",
                !isFiltered
                  ? "bg-rose-400 text-white shadow-sm"
                  : "bg-cream-100 text-stone-500 hover:bg-cream-200 hover:text-stone-700",
              )}
            >
              All
            </button>
            {upcomingExams.map((exam) => {
              const active = examFilter === exam._id;
              return (
                <button
                  key={exam._id}
                  type="button"
                  onClick={() => {
                    setExamFilter(exam._id);
                    setModuleFilter(null);
                  }}
                  aria-pressed={active}
                  className={cx(
                    "inline-flex max-w-[200px] items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors",
                    active
                      ? "bg-rose-400 text-white shadow-sm"
                      : "bg-rose-50 text-rose-600 hover:bg-rose-100",
                  )}
                >
                  <span className="truncate">{exam.title}</span>
                  <span
                    className={cx(
                      "flex-shrink-0 text-[10px]",
                      active ? "text-rose-100" : "text-rose-400",
                    )}
                  >
                    {formatShortDate(exam.date)}
                  </span>
                </button>
              );
            })}
            {filterModules.map((mod) => {
              const active = moduleFilter === mod._id;
              const accent = moduleColor(mod.name, mod.color);
              return (
                <button
                  key={mod._id}
                  type="button"
                  onClick={() => {
                    setExamFilter(null);
                    setModuleFilter(mod._id);
                  }}
                  aria-pressed={active}
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors",
                    active
                      ? "bg-lavender-500 text-white shadow-sm"
                      : "bg-lavender-50 text-lavender-600 hover:bg-lavender-100",
                  )}
                >
                  <span
                    className="h-2 w-2 flex-shrink-0 rounded-full"
                    style={{ backgroundColor: active ? "#ffffff" : accent }}
                  />
                  <span className="max-w-[140px] truncate">{mod.name}</span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Planning horizon"
            className="flex flex-shrink-0 rounded-lg bg-cream-100 p-1"
          >
            {(
              [
                { value: "2w", label: "2 weeks" },
                { value: "exams", label: "Until exams" },
                { value: "30d", label: "30 days" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={horizon === opt.value}
                onClick={() => {
                  setHorizon(opt.value);
                  setHideEmptyOverride(null);
                }}
                className={cx(
                  "rounded-md px-2.5 py-1 text-[11px] font-bold transition-all",
                  horizon === opt.value
                    ? "bg-white text-stone-700 shadow-sm"
                    : "text-stone-400 hover:text-stone-600",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: Summary strip */}
        <div className="flex flex-wrap items-center gap-2 border-t border-cream-100 pt-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-mint-50 px-2.5 py-1 font-bold text-mint-600">
            <CalendarIcon className="h-3.5 w-3.5" />
            {formatDuration(totalPlannedMinutes)} planned
            {totalUnestimatedCount > 0 && (
              <span className="text-[10px] font-semibold text-mint-500">
                +{totalUnestimatedCount} unest.
              </span>
            )}
          </span>

          {behind.totalCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 font-bold text-rose-600">
              <AlertIcon className="h-3.5 w-3.5" />
              {behind.totalCount} behind
              {behind.totalMinutes > 0 && (
                <span className="text-[10px] font-semibold text-rose-500">
                  ({formatCompactDuration(behind.totalMinutes)})
                </span>
              )}
            </span>
          )}

          {(behind.totalCount > 0 || unscheduled.length > 0) && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRescheduleOpen(true)}
            >
              Auto-reschedule
            </Button>
          )}

          {unscheduled.length > 0 && (
            <button
              type="button"
              onClick={() => setUnscheduledOpen((open) => !open)}
              aria-expanded={unscheduledOpen}
              className={cx(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors",
                unscheduledOpen
                  ? "border-amber-300 bg-amber-100 text-amber-800"
                  : "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100",
              )}
            >
              <span>{unscheduled.length} unscheduled</span>
              <ChevronDownIcon
                className={cx(
                  "h-3 w-3 transition-transform",
                  unscheduledOpen && "rotate-180",
                )}
              />
            </button>
          )}

          <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-stone-500">
            <input
              type="checkbox"
              checked={hideEmpty}
              onChange={(event) => setHideEmptyOverride(event.target.checked)}
              className="h-3.5 w-3.5 rounded border-stone-300 text-mint-500 focus:ring-mint-400"
            />
            <span>Hide empty days</span>
          </label>
        </div>

        {/* Row 3: Exam jump chips */}
        {upcomingExams.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-cream-100 pt-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Jump to exam
            </span>
            {upcomingExams.map((exam) => (
              <button
                key={`jump-${exam._id}`}
                type="button"
                onClick={() => handleJumpToExam(exam)}
                className="rounded-md border border-rose-200 bg-rose-50/70 px-2 py-0.5 text-[10px] font-bold text-rose-600 transition-colors hover:bg-rose-100"
              >
                {exam.title} · {formatShortDate(exam.date)}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Unscheduled Steps Tray */}
      {unscheduledOpen && unscheduled.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 shadow-sm">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700">
              Unscheduled steps ({unscheduled.length})
            </h3>
            <button
              type="button"
              onClick={() => setUnscheduledOpen(false)}
              className="text-[11px] font-bold text-amber-700 hover:underline"
            >
              Hide
            </button>
          </div>
          <div className="space-y-2">
            {unscheduled.map((item) => {
              const accent =
                resolveItemColor(item, moduleColorById) ?? "#98d9c2";
              return (
                <div
                  key={item.key}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-cream-200 bg-white px-3 py-2 shadow-sm"
                  style={{ borderLeft: `3px solid ${accent}` }}
                >
                  <button
                    type="button"
                    onClick={() => handleOpenProject(item)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-bold text-stone-700">
                      {item.parentTitle && (
                        <span className="font-semibold text-stone-400">
                          {item.parentTitle} →{" "}
                        </span>
                      )}
                      {item.title}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      {item.moduleName && (
                        <Badge tone="lavender" className="max-w-[110px] truncate">
                          {item.moduleName}
                        </Badge>
                      )}
                      {item.estimateMinutes && item.estimateMinutes > 0 && (
                        <span className="text-[10px] font-bold text-stone-400">
                          {formatCompactDuration(item.estimateMinutes)}
                        </span>
                      )}
                    </div>
                  </button>
                  <div className="flex flex-shrink-0 flex-wrap items-center gap-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleAssignStep(item, todayStr)}
                    >
                      Today
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleAssignStep(item, tomorrow)}
                    >
                      Tomorrow
                    </Button>
                    <input
                      type="date"
                      aria-label={`Schedule ${item.title}`}
                      onChange={(event) => {
                        if (event.target.value) {
                          void handleAssignStep(item, event.target.value);
                        }
                      }}
                      className="rounded-lg border border-cream-200 bg-cream-50 px-2 py-1 text-[10px] font-bold text-stone-600 focus:border-rose-300 focus:outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Day-by-Day Timeline */}
      {visibleDays.length === 0 ? (
        <EmptyState
          title="No planned study days in this horizon"
          message="Try switching horizons or disabling 'Hide empty days'."
        />
      ) : (
        <div className="space-y-3">
          {visibleDays.map((day) => {
            const ratio =
              day.budgetMinutes > 0
                ? day.allProjectsPlannedMinutes / day.budgetMinutes
                : 0;
            const fillPct =
              day.budgetMinutes > 0
                ? Math.min(100, Math.round(ratio * 100))
                : 0;
            const barColor =
              day.overBudgetMinutes > 0
                ? "bg-rose-400"
                : ratio >= 0.85
                  ? "bg-amber-400"
                  : "bg-mint-400";
            const isEditingBudget = editingBudgetDate === day.date;
            const isAssignOpen = assignOpenDate === day.date;

            return (
              <section
                key={day.date}
                id={`plan-day-${day.date}`}
                className={cx(
                  "scroll-mt-4 rounded-2xl border p-3.5 shadow-sm transition-colors",
                  day.isToday
                    ? "border-rose-200 bg-rose-50/20"
                    : day.isBlocked
                      ? "border-lavender-200 bg-lavender-50/25"
                      : "border-cream-200 bg-white",
                )}
              >
                {/* Day Card Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-stone-700">
                      {formatDayHeading(day.date)}
                    </h3>
                    {day.isToday && <Badge tone="rose">Today</Badge>}
                    {day.isBlocked && (
                      <Badge tone="lavender">
                        Blocked · {day.blockedLabel || "Unavailable"}
                      </Badge>
                    )}
                  </div>
                  {onSelectDate && (
                    <button
                      type="button"
                      onClick={() => onSelectDate(day.date)}
                      className="rounded-lg border border-cream-200 bg-white px-2.5 py-1 text-[10px] font-bold text-stone-500 transition-colors hover:border-stone-300 hover:bg-cream-50 hover:text-stone-700"
                    >
                      Open day
                    </button>
                  )}
                </div>

                {/* Inline Capacity Meter */}
                <div className="mt-2.5 rounded-xl border border-cream-100 bg-cream-50/60 px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                    <div className="flex flex-wrap items-center gap-1.5 text-stone-600">
                      <span>{formatDuration(day.plannedMinutes)} planned</span>
                      {isFiltered && day.otherProjectsPlannedMinutes > 0 && (
                        <span className="text-[10px] font-semibold text-stone-400">
                          + {formatDuration(day.otherProjectsPlannedMinutes)} other
                        </span>
                      )}
                      {day.unestimatedCount > 0 && (
                        <span className="text-[10px] font-semibold text-stone-400">
                          · {day.unestimatedCount} unest.
                        </span>
                      )}
                      {day.overBudgetMinutes > 0 && (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                          +{formatCompactDuration(day.overBudgetMinutes)} over
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => openBudgetEditor(day)}
                      className="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-stone-500 transition-colors hover:bg-white hover:text-stone-700"
                    >
                      {day.budgetMinutes > 0
                        ? `Budget: ${formatDuration(day.budgetMinutes)}`
                        : "Set budget"}
                    </button>
                  </div>

                  {day.budgetMinutes > 0 && (
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-cream-200">
                      <div
                        className={cx(
                          "h-full rounded-full transition-all",
                          barColor,
                        )}
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                  )}

                  {isEditingBudget && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-cream-200 pt-2">
                      {BUDGET_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setBudgetInput(String(preset))}
                          className={cx(
                            "rounded-md px-2 py-1 text-[10px] font-bold transition-colors",
                            Number(budgetInput) === preset
                              ? "bg-mint-500 text-white"
                              : "border border-cream-200 bg-white text-stone-600 hover:bg-cream-50",
                          )}
                        >
                          {preset}m
                        </button>
                      ))}
                      <input
                        type="number"
                        min={0}
                        max={960}
                        step={15}
                        value={budgetInput}
                        onChange={(event) => setBudgetInput(event.target.value)}
                        aria-label={`Daily budget for ${day.date}`}
                        placeholder="min"
                        className="w-16 rounded-md border border-cream-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700 focus:border-mint-400 focus:outline-none"
                      />
                      <div className="ml-auto flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleResetBudget(day.date)}
                        >
                          Reset
                        </Button>
                        <Button
                          variant="mint"
                          size="sm"
                          onClick={() => void handleSaveBudget(day.date)}
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Exam Banners */}
                {day.exams.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {day.exams.map((rawExam) => {
                      const exam = examById.get(rawExam._id);
                      if (!exam) return null;
                      return (
                        <ExamScheduleCard
                          key={exam._id}
                          exam={exam}
                          variant="compact"
                          onClick={
                            onSelectExam ? () => onSelectExam(exam) : undefined
                          }
                        />
                      );
                    })}
                  </div>
                )}

                {/* Planned Items */}
                {day.items.length > 0 ? (
                  <div className="mt-2.5 space-y-2">
                    {day.items.map((item) => (
                      <PlannedStepCard
                        key={item.key}
                        item={item}
                        moduleColorHex={resolveItemColor(item, moduleColorById)}
                        isToday={day.isToday}
                        onToggleDone={() => handleToggleDone(item)}
                        onOpenProject={() => handleOpenProject(item)}
                        onStartPomo={
                          onStartPomo
                            ? () => handleStartPomoItem(item)
                            : undefined
                        }
                        onToggleMyDay={
                          day.isToday
                            ? () => handleToggleMyDay(item)
                            : undefined
                        }
                        onShiftDay={(delta) => handleShiftDay(item, delta)}
                        onChangeDate={(nextDate) =>
                          handleChangeDate(item, nextDate)
                        }
                        onChangeStartTime={
                          item.kind === "subtask"
                            ? (nextTime) => handleChangeStartTime(item, nextTime)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <p className="mt-2.5 text-xs font-medium text-stone-400">
                    {day.isBlocked
                      ? "Blocked day — no study steps scheduled."
                      : "Nothing scheduled yet."}
                  </p>
                )}

                {/* Quick "+ Assign unscheduled" dropdown */}
                {unscheduled.length > 0 && (
                  <div className="mt-2.5 border-t border-cream-100 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAssignOpenDate(isAssignOpen ? null : day.date)
                      }
                      aria-expanded={isAssignOpen}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-stone-500 transition-colors hover:bg-cream-100 hover:text-stone-700"
                    >
                      <PlusIcon className="h-3 w-3" />
                      <span>Assign unscheduled</span>
                    </button>
                    {isAssignOpen && (
                      <div className="mt-1.5 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-cream-200 bg-cream-50 p-2">
                        {unscheduled.map((item) => (
                          <button
                            key={`assign-${day.date}-${item.key}`}
                            type="button"
                            onClick={() => {
                              void handleAssignStep(item, day.date);
                              setAssignOpenDate(null);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-cream-200 bg-white px-2.5 py-1.5 text-left text-xs transition-colors hover:border-mint-300 hover:bg-mint-50"
                          >
                            <span className="min-w-0 flex-1 truncate font-semibold text-stone-700">
                              {item.parentTitle && (
                                <span className="text-stone-400">
                                  {item.parentTitle} →{" "}
                                </span>
                              )}
                              {item.title}
                            </span>
                            {item.estimateMinutes && item.estimateMinutes > 0 && (
                              <span className="flex-shrink-0 rounded bg-cream-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-500">
                                {formatCompactDuration(item.estimateMinutes)}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}

          {hiddenCount > 0 && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setHideEmptyOverride(false)}
                className="text-xs font-bold text-stone-400 transition-colors hover:text-stone-600"
              >
                Show {hiddenCount} hidden empty{" "}
                {hiddenCount === 1 ? "day" : "days"}
              </button>
            </div>
          )}
        </div>
      )}

      {rescheduleOpen && (
        <RescheduleModal
          today={todayStr}
          initialTaskId={initialRescheduleTaskId}
          onClose={() => setRescheduleOpen(false)}
        />
      )}
    </div>
  );
}
