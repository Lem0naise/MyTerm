import { useEffect, useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useGuest } from "../../hooks/useGuestMode";
import { readHashQueryParam } from "../../hooks/useHashTab";
import { useTodayLocal } from "../../hooks/useTodayLocal";
import { useToast } from "../../data/toastContext";
import { useEventActions } from "../../data/useEventActions";
import { examInputToPatch, useExams } from "../../data/useExams";
import { useModules } from "../../data/useModules";
import { usePlanning } from "../../data/usePlanning";
import { useAggregatedSpent } from "../../data/usePomoSessions";
import { useTimetableForDate } from "../../data/useTimetableEvents";
import { useTodos } from "../../data/useTodos";
import { useTaskEditor } from "../tasks/taskModalsContext";
import { cx } from "../../lib/cx";
import { addDaysLocal, startOfWeekLocal } from "../../lib/date";
import { formatCompactDuration, formatDuration } from "../../lib/duration";
import { renderLinkedText } from "../../lib/linkify";
import { moduleColor } from "../../lib/moduleColors";
import {
  computeProjectProgress,
  formatShortDate,
  getBlockedRangeForDate,
  getEffectiveDailyBudget,
  selectPlannedWorkForDate,
  selectUnscheduledSubTasks,
  type PlannedWorkItem,
} from "../../lib/tasks";
import { STATUS_META } from "../../lib/timetableStatus";
import type { Exam, TimetableEvent, Todo } from "../../lib/types";
import { PlusIcon } from "../icons";
import type { StartableTask } from "../pomo/startForTask";
import { ExamForm } from "../settings/ExamManager";
import { Button } from "../ui/Button";
import { Badge, EmptyState, Spinner } from "../ui/Feedback";
import { Modal } from "../ui/Modal";
import { PageHeader, PageShell } from "../ui/PageShell";
import { useConfirm } from "../ui/confirmContext";
import {
  DayGridColumn,
  DayStripCell,
  GRID_HOURS,
  GRID_START_HOUR,
  PlannedStepDragPreview,
  type ScheduleDragData,
  type ScheduleDropData,
} from "./DayColumn";
import { EventCard } from "./EventCard";
import { ExamScheduleCard } from "./ExamScheduleCard";
import { PlannedStepCard } from "./PlannedStepCard";
import { StudyPlanView } from "./StudyPlanView";
import { StudyStepModal } from "./StudyStepModal";
import { WeekNav } from "./WeekNav";

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

type ScheduleViewMode = "day" | "week" | "plan";

const BUDGET_PRESETS = [60, 90, 120, 180];

function dateInfo(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00");
  return {
    dayOfWeek: d.getDay(),
    display: `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`,
  };
}

function weekDays(dateStr: string) {
  const monday = startOfWeekLocal(dateStr);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDaysLocal(monday, index);
    const day = new Date(date + "T12:00:00");
    return {
      date,
      dayOfWeek: day.getDay(),
      label: SHORT_DAYS[day.getDay()],
      dateNum: day.getDate(),
    };
  });
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function readDateParam(): string | null {
  const param = readHashQueryParam("date");
  return param && YMD_RE.test(param) ? param : null;
}

function readViewParam(): ScheduleViewMode | null {
  const param = readHashQueryParam("view");
  if (param === "day" || param === "week" || param === "plan") return param;
  return null;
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

export function TodayView({
  onGoToTodos,
  onGoToExams,
  onStartPomo,
}: {
  onGoToTodos: () => void;
  onGoToExams?: () => void;
  onStartPomo?: (task: StartableTask) => void;
}) {
  const { isGuest } = useGuest();
  const todayStr = useTodayLocal();
  const { push } = useToast();

  // `null` means "follow today", so a tab left open moves to the new day.
  const [pickedDate, setPickedDate] = useState<string | null>(() =>
    readDateParam(),
  );
  const selectedDate = pickedDate ?? todayStr;
  const [viewMode, setViewMode] = useState<ScheduleViewMode>(
    () => readViewParam() ?? "week",
  );
  const [planExamFilter, setPlanExamFilter] = useState<string | null>(() =>
    readHashQueryParam("exam"),
  );
  const [planModuleFilter, setPlanModuleFilter] = useState<string | null>(() =>
    readHashQueryParam("module"),
  );

  const [selectedEvent, setSelectedEvent] = useState<{
    event: TimetableEvent;
    date: string;
  } | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [editingExam, setEditingExam] = useState(false);
  const [selectedStepRef, setSelectedStepRef] = useState<{
    key: string;
    date: string;
  } | null>(null);
  const [draggingItem, setDraggingItem] = useState<PlannedWorkItem | null>(
    null,
  );
  const [editingDayBudget, setEditingDayBudget] = useState(false);
  const [dayBudgetInput, setDayBudgetInput] = useState("");
  const [assignOpen, setAssignOpen] = useState(false);

  useEffect(() => {
    const syncHashParams = () => {
      const nextDate = readDateParam();
      if (nextDate) setPickedDate(nextDate);
      const nextView = readViewParam();
      if (nextView) setViewMode(nextView);
      const nextExam = readHashQueryParam("exam");
      const nextModule = readHashQueryParam("module");
      if (nextExam || nextModule) {
        setPlanExamFilter(nextExam);
        setPlanModuleFilter(nextExam ? null : nextModule);
      } else if (nextView === "plan") {
        setPlanExamFilter(null);
        setPlanModuleFilter(null);
      }
    };
    window.addEventListener("hashchange", syncHashParams);
    return () => window.removeEventListener("hashchange", syncHashParams);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
  );

  const info = dateInfo(selectedDate);
  const days = useMemo(() => weekDays(selectedDate), [selectedDate]);
  const isToday = selectedDate === todayStr;
  const isFuture = selectedDate > todayStr;

  const { events, loading } = useTimetableForDate(
    selectedDate,
    info.dayOfWeek,
    !isGuest && viewMode === "day",
  );
  const { exams, actions: examActions } = useExams();
  const modules = useModules();
  const { todos, actions: todoActions } = useTodos({ includeCompleted: true });
  const spent = useAggregatedSpent();
  const { planning, actions: planningActions } = usePlanning();
  const actions = useEventActions();
  const { openEditTask, openTaskFocus } = useTaskEditor();
  const confirm = useConfirm();

  const allTodos = useMemo(() => todos ?? [], [todos]);
  const pendingTodos = useMemo(
    () => allTodos.filter((todo) => !todo.completed),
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

  const autoFillPlanned = planning.autoFillPlannedToMyDay;

  const weekPlannedByDate = useMemo(() => {
    const map = new Map<
      string,
      {
        items: PlannedWorkItem[];
        stripItems: PlannedWorkItem[];
        timeBlockedItems: PlannedWorkItem[];
        plannedMinutes: number;
        budgetMinutes: number;
        blockedLabel?: string;
      }
    >();
    for (const day of days) {
      const items = selectPlannedWorkForDate(
        allTodos,
        spent,
        day.date,
        todayStr,
        autoFillPlanned,
      );
      const stripItems: PlannedWorkItem[] = [];
      const timeBlockedItems: PlannedWorkItem[] = [];
      let plannedMinutes = 0;
      for (const item of items) {
        if (!item.done) plannedMinutes += item.remainingMinutes;
        if (item.kind === "subtask" && item.plannedStartTime) {
          timeBlockedItems.push(item);
        } else {
          stripItems.push(item);
        }
      }
      const blocked = getBlockedRangeForDate(day.date, planning.blockedRanges);
      map.set(day.date, {
        items,
        stripItems,
        timeBlockedItems,
        plannedMinutes,
        budgetMinutes: getEffectiveDailyBudget(planning, day.date),
        blockedLabel: blocked?.label,
      });
    }
    return map;
  }, [days, allTodos, spent, todayStr, autoFillPlanned, planning]);

  const selectedDayPlannedItems = useMemo(
    () =>
      selectPlannedWorkForDate(
        allTodos,
        spent,
        selectedDate,
        todayStr,
        autoFillPlanned,
      ),
    [allTodos, spent, selectedDate, todayStr, autoFillPlanned],
  );

  const selectedDayPlannedMinutes = useMemo(
    () =>
      selectedDayPlannedItems.reduce(
        (sum, item) => (item.done ? sum : sum + item.remainingMinutes),
        0,
      ),
    [selectedDayPlannedItems],
  );
  const selectedDayUnestimatedCount = useMemo(
    () =>
      selectedDayPlannedItems.filter((item) => !item.done && !item.hasEstimate)
        .length,
    [selectedDayPlannedItems],
  );
  const selectedDayBudget = getEffectiveDailyBudget(planning, selectedDate);
  const selectedDayBlocked = getBlockedRangeForDate(
    selectedDate,
    planning.blockedRanges,
  );
  const selectedDayOverMinutes =
    selectedDayBudget > 0
      ? Math.max(0, selectedDayPlannedMinutes - selectedDayBudget)
      : 0;

  const unscheduledSteps = useMemo(
    () =>
      selectUnscheduledSubTasks(pendingTodos, spent, todayStr, { exams }),
    [pendingTodos, spent, todayStr, exams],
  );

  const selectedExam = useMemo(
    () =>
      selectedExamId
        ? (exams.find((e) => e._id === selectedExamId) ?? null)
        : null,
    [exams, selectedExamId],
  );

  const selectedExamLinkedTodos = useMemo(() => {
    if (!selectedExam) return [];
    return pendingTodos.filter(
      (todo) =>
        todo.examId === selectedExam._id ||
        (!todo.examId &&
          Boolean(selectedExam.moduleId) &&
          todo.moduleId === selectedExam.moduleId),
    );
  }, [selectedExam, pendingTodos]);

  const selectedStep = useMemo(() => {
    if (!selectedStepRef) return null;
    const fromWeek = weekPlannedByDate
      .get(selectedStepRef.date)
      ?.items.find((item) => item.key === selectedStepRef.key);
    if (fromWeek) return fromWeek;
    // Fallback lookup across all todos if the step moved to another date.
    for (const todo of allTodos) {
      if (todo._id === selectedStepRef.key) {
        return (
          selectPlannedWorkForDate(
            [todo],
            spent,
            todo.dueDate ?? todo.focusDate ?? selectedStepRef.date,
            todayStr,
            autoFillPlanned,
          ).find((item) => item.key === selectedStepRef.key) ?? null
        );
      }
      for (const st of todo.subTasks ?? []) {
        const key = `${todo._id}::${st.id}`;
        if (key === selectedStepRef.key) {
          return (
            selectPlannedWorkForDate(
              [todo],
              spent,
              st.plannedDate ?? "",
              todayStr,
              autoFillPlanned,
            ).find((item) => item.key === key) ?? null
          );
        }
      }
    }
    return null;
  }, [
    selectedStepRef,
    weekPlannedByDate,
    allTodos,
    spent,
    todayStr,
    autoFillPlanned,
  ]);

  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const currentTime = `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes(),
  ).padStart(2, "0")}`;

  const closeSheet = () => setSelectedEvent(null);
  const closeExamSheet = () => {
    setSelectedExamId(null);
    setEditingExam(false);
  };
  const openExamSheet = (exam: Exam) => {
    setSelectedExamId(exam._id);
    setEditingExam(false);
  };

  const handleToggleDone = (event: TimetableEvent, date: string) => {
    void actions.toggleDone(
      event._id,
      date,
      event.occurrence?.status ?? "pending",
    );
    closeSheet();
  };

  const handleAddTodo = (event: TimetableEvent, date: string) => {
    void actions.addTodo(event._id, date, todayStr);
    closeSheet();
  };

  const handleEditTodo = (event: TimetableEvent) => {
    if (event.occurrence?.linkedTodo) {
      openEditTask(event.occurrence.linkedTodo);
      closeSheet();
    }
  };

  const handleRemoveTodo = async (event: TimetableEvent, date: string) => {
    const ok = await confirm({
      title: "Remove the catch-up task?",
      message: `"${event.occurrence?.linkedTodo?.title ?? event.title}" will be deleted and the lecture marked as skipped.`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    void actions.removeTodo(event._id, date);
    closeSheet();
  };

  const handleSkip = (event: TimetableEvent, date: string) => {
    void actions.setStatus(event._id, date, "skipped");
    closeSheet();
  };

  const handleRestore = (event: TimetableEvent, date: string) => {
    void actions.setStatus(event._id, date, "pending");
    closeSheet();
  };

  const handleToggleStepDone = (item: PlannedWorkItem) => {
    if (item.kind === "subtask" && item.subTaskId) {
      void todoActions.patchSubTask(item.taskId, item.subTaskId, {
        done: !item.done,
      });
    } else {
      void todoActions.complete(item.taskId, !item.done);
    }
  };

  const handleOpenStepProject = (item: PlannedWorkItem) => {
    const todo = todoById.get(item.taskId);
    if (todo) openTaskFocus(todo);
  };

  const handleStartStepPomo = (item: PlannedWorkItem) => {
    if (!onStartPomo) return;
    onStartPomo({
      _id: item.taskId,
      title: item.parentTitle ?? item.title,
      moduleName: item.moduleName,
      subTaskId: item.subTaskId,
      subTaskName: item.kind === "subtask" ? item.title : undefined,
    });
  };

  const handleToggleStepMyDay = (item: PlannedWorkItem) => {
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

  const handleShiftStepDay = (item: PlannedWorkItem, delta: -1 | 1) => {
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

  const handleChangeStepDate = (
    item: PlannedWorkItem,
    nextDate: string | null,
  ) => {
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

  const handleChangeStepStartTime = (
    item: PlannedWorkItem,
    nextTime: string | null,
  ) => {
    if (item.kind === "subtask" && item.subTaskId) {
      void todoActions.patchSubTask(item.taskId, item.subTaskId, {
        plannedStartTime: nextTime,
      });
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as ScheduleDragData | undefined;
    if (data?.type === "planned-item") {
      setDraggingItem(data.item);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingItem(null);
    const drag = event.active.data.current as ScheduleDragData | undefined;
    const drop = event.over?.data.current as ScheduleDropData | undefined;
    if (!drag || drag.type !== "planned-item" || !drop) return;
    const { item } = drag;
    if (item.kind !== "subtask" || !item.subTaskId) return;

    if (drop.type === "strip") {
      if (item.date === drop.date && !item.plannedStartTime) return;
      void todoActions.patchSubTask(item.taskId, item.subTaskId, {
        plannedDate: drop.date,
        plannedStartTime: null,
      });
      push(`Moved to ${formatShortDate(drop.date)}`);
      return;
    }

    if (drop.type === "slot") {
      if (item.date === drop.date && item.plannedStartTime === drop.startTime) {
        return;
      }
      void todoActions.patchSubTask(item.taskId, item.subTaskId, {
        plannedDate: drop.date,
        plannedStartTime: drop.startTime,
      });
      push(`Time-blocked ${formatShortDate(drop.date)} at ${drop.startTime}`);
    }
  };

  const handleDragCancel = () => setDraggingItem(null);

  const handleSaveDayBudget = async () => {
    const parsed = Number(dayBudgetInput);
    const minutes =
      Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : null;
    const ok = await planningActions.setDailyBudget(selectedDate, minutes);
    if (ok) {
      setEditingDayBudget(false);
      push(
        minutes !== null
          ? `Budget for ${formatShortDate(selectedDate)} set to ${formatDuration(minutes)}`
          : `Budget override cleared for ${formatShortDate(selectedDate)}`,
      );
    }
  };

  const handleResetDayBudget = async () => {
    const ok = await planningActions.setDailyBudget(selectedDate, null);
    if (ok) {
      setEditingDayBudget(false);
      push(`Budget reset for ${formatShortDate(selectedDate)}`);
    }
  };

  const handleAssignUnscheduledToDay = async (item: PlannedWorkItem) => {
    if (!item.subTaskId) return;
    await todoActions.patchSubTask(item.taskId, item.subTaskId, {
      plannedDate: selectedDate,
    });
    setAssignOpen(false);
    push(`Scheduled for ${formatShortDate(selectedDate)}`, "success");
  };

  if (isGuest && exams.length === 0 && pendingTodos.length === 0) {
    return (
      <PageShell width="md">
        <PageHeader
          title="schedule"
          actions={
            onGoToExams ? (
              <Button variant="secondary" size="sm" onClick={onGoToExams}>
                Exams
              </Button>
            ) : undefined
          }
        />
        <EmptyState
          title="Sign in to see your timetable"
          message="Import your university timetable to track classes, or add exams and tasks to plan your revision."
          action={
            <div className="flex items-center gap-2">
              {onGoToExams && (
                <Button variant="primary" size="sm" onClick={onGoToExams}>
                  Add an exam
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={onGoToTodos}>
                Go to tasks
              </Button>
            </div>
          }
        />
      </PageShell>
    );
  }

  const list = isGuest ? [] : (events ?? []);
  const selectedDateExams = exams.filter((exam) => exam.date === selectedDate);
  const dayListItems: Array<
    | { kind: "exam"; exam: Exam; sortKey: string }
    | { kind: "event"; event: TimetableEvent; sortKey: string }
  > = [
    ...selectedDateExams.map((exam) => ({
      kind: "exam" as const,
      exam,
      sortKey: exam.time ?? "",
    })),
    ...list.map((event) => ({
      kind: "event" as const,
      event,
      sortKey: event.startTime,
    })),
  ].sort((a, b) => {
    const aUntimed = a.sortKey === "";
    const bUntimed = b.sortKey === "";
    if (aUntimed !== bUntimed) return aUntimed ? -1 : 1;
    if (a.sortKey !== b.sortKey) return a.sortKey.localeCompare(b.sortKey);
    if (a.kind !== b.kind) return a.kind === "exam" ? -1 : 1;
    return 0;
  });

  const doneCount = list.filter((e) => e.occurrence?.status === "done").length;
  const todoCount = list.filter((e) => e.occurrence?.status === "todo").length;
  const skippedCount = list.filter(
    (e) => e.occurrence?.status === "skipped",
  ).length;
  const remaining = Math.max(
    0,
    list.length - doneCount - skippedCount - todoCount,
  );

  const selectedDayRatio =
    selectedDayBudget > 0 ? selectedDayPlannedMinutes / selectedDayBudget : 0;
  const selectedDayBarColor =
    selectedDayOverMinutes > 0
      ? "bg-rose-400"
      : selectedDayRatio >= 0.85
        ? "bg-amber-400"
        : "bg-mint-400";

  const eventCardProps = (event: TimetableEvent, date: string) => ({
    event,
    date,
    today: todayStr,
    currentTime,
    onToggleDone: () => handleToggleDone(event, date),
    onAddTodo: () => handleAddTodo(event, date),
    onEditTodo: () => handleEditTodo(event),
    onRemoveTodo: () => void handleRemoveTodo(event, date),
    onSkip: () => handleSkip(event, date),
    onRestore: () => handleRestore(event, date),
  });

  return (
    <PageShell width="list">
      {isGuest && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">
          Sign in to import university classes — your exams and planned study
          steps still show up here.
        </div>
      )}

      {viewMode !== "plan" && (
        <WeekNav
          weekDays={days}
          selectedDate={selectedDate}
          todayStr={todayStr}
          onSelectDay={(date) => setPickedDate(date === todayStr ? null : date)}
          onPrevWeek={() => setPickedDate(addDaysLocal(selectedDate, -7))}
          onNextWeek={() => setPickedDate(addDaysLocal(selectedDate, 7))}
        />
      )}

      <PageHeader
        title={viewMode === "plan" ? "study plan" : info.display}
        subtitle={
          viewMode === "plan" ? (
            "Multi-week revision schedule and daily study capacity"
          ) : (
            <span className="flex flex-wrap items-center gap-1.5">
              {isToday ? "Today" : isFuture ? "Upcoming" : "Past"}
              {todoCount > 0 && (
                <button
                  type="button"
                  onClick={onGoToTodos}
                  className="font-bold text-amber-600 underline-offset-2 hover:underline"
                >
                  · {todoCount} catch-up {todoCount === 1 ? "task" : "tasks"}
                </button>
              )}
            </span>
          )
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {onGoToExams && (
              <Button variant="secondary" size="sm" onClick={onGoToExams}>
                Exams
              </Button>
            )}
            {viewMode !== "plan" && !isToday && (
              <button
                type="button"
                onClick={() => setPickedDate(null)}
                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-500 transition-colors hover:bg-rose-100"
              >
                Today
              </button>
            )}
            <div className="flex rounded-lg bg-cream-100 p-1">
              {(
                [
                  { value: "day", label: "List" },
                  { value: "week", label: "Week" },
                  { value: "plan", label: "Plan" },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  aria-pressed={viewMode === mode.value}
                  onClick={() => setViewMode(mode.value)}
                  className={`rounded-md px-3 py-1 text-xs font-bold transition-all ${
                    viewMode === mode.value
                      ? "bg-white text-stone-700 shadow-sm"
                      : "text-stone-400 hover:text-stone-600"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        }
      />

      {viewMode === "plan" ? (
        <StudyPlanView
          todayStr={todayStr}
          initialExamId={planExamFilter}
          initialModuleId={planModuleFilter}
          onSelectDate={(date) => {
            setPickedDate(date === todayStr ? null : date);
            setViewMode("day");
          }}
          onSelectExam={openExamSheet}
          onStartPomo={onStartPomo}
        />
      ) : viewMode === "week" ? (
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <div className="overflow-x-auto pb-4">
            <div className="min-w-[740px] overflow-hidden rounded-xl border border-cream-200 bg-white">
              {/* Synchronized Top Row: Headers + Droppable Daily Study Strips */}
              <div className="flex border-b border-cream-200 bg-cream-50/40">
                <div className="flex w-12 flex-shrink-0 flex-col border-r border-cream-100">
                  <div className="h-[52px] border-b border-cream-200 bg-cream-50/60" />
                  <div className="flex flex-1 items-start justify-center pt-1.5 text-[9px] font-bold uppercase tracking-wider text-stone-400">
                    Study
                  </div>
                </div>
                {days.map((day) => {
                  const data = weekPlannedByDate.get(day.date);
                  return (
                    <DayStripCell
                      key={day.date}
                      day={day}
                      todayStr={todayStr}
                      isSelected={day.date === selectedDate}
                      exams={exams.filter((exam) => exam.date === day.date)}
                      stripItems={data?.stripItems ?? []}
                      plannedMinutes={data?.plannedMinutes ?? 0}
                      budgetMinutes={data?.budgetMinutes ?? 0}
                      blockedLabel={data?.blockedLabel}
                      moduleColorById={moduleColorById}
                      isDraggingStep={Boolean(draggingItem)}
                      onSelectDay={(date) =>
                        setPickedDate(date === todayStr ? null : date)
                      }
                      onSelectExam={openExamSheet}
                      onSelectStep={(item) =>
                        setSelectedStepRef({ key: item.key, date: item.date })
                      }
                      onToggleStepDone={handleToggleStepDone}
                    />
                  );
                })}
              </div>

              {/* Synchronized Hourly Grid Row (08:00 – 23:00) */}
              <div className="flex">
                <div className="w-12 flex-shrink-0 border-r border-cream-100">
                  {Array.from(
                    { length: GRID_HOURS },
                    (_, i) => i + GRID_START_HOUR,
                  ).map((hour, index) => (
                    <div
                      key={hour}
                      className="relative h-[56px] border-b border-cream-50"
                    >
                      <span
                        className={cx(
                          "absolute left-0 right-0 z-10 mx-1 bg-white text-center text-[9px] font-bold text-stone-400",
                          index === 0 ? "top-0.5" : "-top-2",
                        )}
                      >
                        {String(hour).padStart(2, "0")}:00
                      </span>
                    </div>
                  ))}
                </div>
                {days.map((day) => {
                  const data = weekPlannedByDate.get(day.date);
                  return (
                    <DayGridColumn
                      key={day.date}
                      day={day}
                      todayStr={todayStr}
                      isSelected={day.date === selectedDate}
                      currentTime={currentTime}
                      exams={exams.filter((exam) => exam.date === day.date)}
                      timeBlockedItems={data?.timeBlockedItems ?? []}
                      moduleColorById={moduleColorById}
                      blockedLabel={data?.blockedLabel}
                      onSelectEvent={(event) =>
                        setSelectedEvent({ event, date: day.date })
                      }
                      onSelectExam={openExamSheet}
                      onSelectStep={(item) =>
                        setSelectedStepRef({ key: item.key, date: item.date })
                      }
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <DragOverlay dropAnimation={null}>
            {draggingItem && (
              <PlannedStepDragPreview
                item={draggingItem}
                accent={resolveItemColor(draggingItem, moduleColorById)}
              />
            )}
          </DragOverlay>
        </DndContext>
      ) : (
        <div className="space-y-6">
          {selectedDayBlocked && (
            <div className="flex items-center gap-2 rounded-xl border border-lavender-200 bg-lavender-50 px-3 py-2 text-xs font-bold text-lavender-600">
              <Badge tone="lavender">Blocked</Badge>
              <span>{selectedDayBlocked.label || "Unavailable day"}</span>
            </div>
          )}

          {/* Classes & Exams */}
          {!isGuest && loading && !events ? (
            <Spinner />
          ) : dayListItems.length === 0 ? (
            <EmptyState
              title={`No classes or exams ${isToday ? "today" : "on this day"}`}
              message="Import or add events in Settings → Timetable."
            />
          ) : (
            <div>
              <div className="space-y-2">
                {dayListItems.map((item) =>
                  item.kind === "exam" ? (
                    <ExamScheduleCard
                      key={`exam-${item.exam._id}`}
                      exam={item.exam}
                      onClick={() => openExamSheet(item.exam)}
                    />
                  ) : (
                    <EventCard
                      key={item.event._id}
                      {...eventCardProps(item.event, selectedDate)}
                    />
                  ),
                )}
              </div>
              {list.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-3 text-xs font-bold text-stone-400">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${STATUS_META.done.dot}`}
                    />
                    {doneCount} done
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${STATUS_META.todo.dot}`}
                    />
                    {todoCount} as tasks
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${STATUS_META.pending.dot}`}
                    />
                    {remaining} remaining
                  </span>
                  {skippedCount > 0 && (
                    <span className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${STATUS_META.skipped.dot}`}
                      />
                      {skippedCount} skipped
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Planned Study Section */}
          <section className="space-y-3 rounded-2xl border border-cream-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-stone-700">
                  Planned study
                </h2>
                <span className="text-xs font-bold text-mint-600">
                  {formatDuration(selectedDayPlannedMinutes)}
                  {selectedDayBudget > 0 && (
                    <span className="text-stone-400">
                      {" "}
                      / {formatDuration(selectedDayBudget)}
                    </span>
                  )}
                </span>
                {selectedDayUnestimatedCount > 0 && (
                  <span className="text-[10px] font-semibold text-stone-400">
                    +{selectedDayUnestimatedCount} unest.
                  </span>
                )}
                {selectedDayOverMinutes > 0 && (
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                    +{formatCompactDuration(selectedDayOverMinutes)} over
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (editingDayBudget) {
                    setEditingDayBudget(false);
                  } else {
                    setDayBudgetInput(
                      selectedDayBudget > 0 ? String(selectedDayBudget) : "",
                    );
                    setEditingDayBudget(true);
                  }
                }}
                className="rounded-lg border border-cream-200 bg-cream-50 px-2.5 py-1 text-[10px] font-bold text-stone-600 transition-colors hover:bg-cream-100"
              >
                {editingDayBudget
                  ? "Close"
                  : selectedDayBudget > 0
                    ? "Edit budget"
                    : "Set budget"}
              </button>
            </div>

            {selectedDayBudget > 0 && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-cream-200">
                <div
                  className={cx(
                    "h-full rounded-full transition-all",
                    selectedDayBarColor,
                  )}
                  style={{
                    width: `${Math.min(100, Math.round(selectedDayRatio * 100))}%`,
                  }}
                />
              </div>
            )}

            {editingDayBudget && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-cream-200 bg-cream-50 p-2.5">
                {BUDGET_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDayBudgetInput(String(preset))}
                    className={cx(
                      "rounded-md px-2 py-1 text-[10px] font-bold transition-colors",
                      Number(dayBudgetInput) === preset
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
                  value={dayBudgetInput}
                  onChange={(event) => setDayBudgetInput(event.target.value)}
                  aria-label="Daily study budget in minutes"
                  placeholder="min"
                  className="w-16 rounded-md border border-cream-200 bg-white px-2 py-1 text-[11px] font-bold text-stone-700 focus:border-mint-400 focus:outline-none"
                />
                <div className="ml-auto flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleResetDayBudget()}
                  >
                    Reset
                  </Button>
                  <Button
                    variant="mint"
                    size="sm"
                    onClick={() => void handleSaveDayBudget()}
                  >
                    Save
                  </Button>
                </div>
              </div>
            )}

            {selectedDayPlannedItems.length > 0 ? (
              <div className="space-y-2">
                {selectedDayPlannedItems.map((item) => (
                  <PlannedStepCard
                    key={item.key}
                    item={item}
                    moduleColorHex={resolveItemColor(item, moduleColorById)}
                    isToday={isToday}
                    onToggleDone={() => handleToggleStepDone(item)}
                    onOpenProject={() => handleOpenStepProject(item)}
                    onStartPomo={
                      onStartPomo
                        ? () => handleStartStepPomo(item)
                        : undefined
                    }
                    onToggleMyDay={
                      isToday ? () => handleToggleStepMyDay(item) : undefined
                    }
                    onShiftDay={(delta) => handleShiftStepDay(item, delta)}
                    onChangeDate={(nextDate) =>
                      handleChangeStepDate(item, nextDate)
                    }
                    onChangeStartTime={
                      item.kind === "subtask"
                        ? (nextTime) =>
                            handleChangeStepStartTime(item, nextTime)
                        : undefined
                    }
                  />
                ))}
              </div>
            ) : (
              <p className="py-2 text-xs font-medium text-stone-400">
                No study steps planned for this day.
              </p>
            )}

            {unscheduledSteps.length > 0 && (
              <div className="border-t border-cream-100 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignOpen((open) => !open)}
                  aria-expanded={assignOpen}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-stone-500 transition-colors hover:bg-cream-100 hover:text-stone-700"
                >
                  <PlusIcon className="h-3.5 w-3.5" />
                  <span>Schedule an unscheduled step ({unscheduledSteps.length})</span>
                </button>
                {assignOpen && (
                  <div className="mt-2 max-h-52 space-y-1 overflow-y-auto rounded-xl border border-cream-200 bg-cream-50 p-2">
                    {unscheduledSteps.map((item) => (
                      <button
                        key={`day-assign-${item.key}`}
                        type="button"
                        onClick={() => void handleAssignUnscheduledToDay(item)}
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
        </div>
      )}

      {selectedEvent && (
        <Modal
          onClose={closeSheet}
          title={new Date(selectedEvent.date + "T12:00:00").toLocaleDateString(
            "en-GB",
            {
              weekday: "short",
              month: "short",
              day: "numeric",
            },
          )}
          size="lg"
        >
          <EventCard
            {...eventCardProps(selectedEvent.event, selectedEvent.date)}
          />
          <div className="mt-4 flex justify-end">
            <Button variant="secondary" onClick={closeSheet}>
              Close
            </Button>
          </div>
        </Modal>
      )}

      {selectedStep && (
        <StudyStepModal
          item={selectedStep}
          today={todayStr}
          moduleColorHex={resolveItemColor(selectedStep, moduleColorById)}
          onClose={() => setSelectedStepRef(null)}
          onToggleDone={() => handleToggleStepDone(selectedStep)}
          onOpenProject={() => handleOpenStepProject(selectedStep)}
          onStartPomo={
            onStartPomo ? () => handleStartStepPomo(selectedStep) : undefined
          }
          onToggleMyDay={
            !selectedStep.done
              ? () => handleToggleStepMyDay(selectedStep)
              : undefined
          }
          onUpdateSchedule={(patch) => {
            if (selectedStep.kind === "subtask" && selectedStep.subTaskId) {
              void todoActions.patchSubTask(
                selectedStep.taskId,
                selectedStep.subTaskId,
                patch,
              );
              if (patch.plannedDate === null) {
                push("Step unscheduled");
              } else if (patch.plannedDate && patch.plannedStartTime) {
                push(
                  `Time-blocked ${formatShortDate(patch.plannedDate)} at ${patch.plannedStartTime}`,
                );
              } else if (patch.plannedDate) {
                push(`Moved to ${formatShortDate(patch.plannedDate)}`);
              }
            }
          }}
        />
      )}

      {selectedExam && (
        <Modal
          onClose={closeExamSheet}
          title={new Date(selectedExam.date + "T12:00:00").toLocaleDateString(
            "en-GB",
            {
              weekday: "short",
              month: "short",
              day: "numeric",
            },
          )}
          size="md"
          footer={
            editingExam ? undefined : (
              <>
                <Button
                  variant="secondary"
                  onClick={() => setEditingExam(true)}
                >
                  Edit
                </Button>
                {onGoToExams && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      closeExamSheet();
                      onGoToExams();
                    }}
                  >
                    All exams
                  </Button>
                )}
                <Button variant="primary" onClick={closeExamSheet}>
                  Close
                </Button>
              </>
            )
          }
        >
          {editingExam ? (
            <ExamForm
              initial={selectedExam}
              modules={modules}
              showModuleSelect={modules.length > 0}
              onSubmit={(input) =>
                examActions.update(
                  selectedExam._id,
                  examInputToPatch(input, modules.length > 0),
                )
              }
              onCancel={() => setEditingExam(false)}
            />
          ) : (
            <div className="space-y-3">
              <ExamScheduleCard exam={selectedExam} variant="full" />

              {selectedExam.notes && (
                <div className="rounded-xl bg-cream-50 px-3 py-2 text-xs leading-relaxed text-stone-600">
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Notes
                  </p>
                  <p className="whitespace-pre-wrap">
                    {renderLinkedText(selectedExam.notes)}
                  </p>
                </div>
              )}

              {selectedExamLinkedTodos.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Linked projects & tasks
                  </p>
                  {selectedExamLinkedTodos.map((todo) => {
                    const progress = computeProjectProgress(todo, spent);
                    return (
                      <button
                        key={todo._id}
                        type="button"
                        onClick={() => {
                          closeExamSheet();
                          openTaskFocus(todo);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg border border-cream-200 bg-white px-2.5 py-2 text-left transition-colors hover:border-lavender-200 hover:bg-lavender-50/40"
                      >
                        <span className="min-w-0 flex-1 truncate text-xs font-bold text-stone-700">
                          {todo.title}
                        </span>
                        {progress.progressPercent !== null && (
                          <span className="flex-shrink-0 rounded bg-mint-50 px-1.5 py-0.5 text-[10px] font-bold text-mint-600">
                            {progress.progressPercent}%
                          </span>
                        )}
                        {progress.estimateMinutes !== null && (
                          <span className="flex-shrink-0 text-[10px] font-bold text-stone-400">
                            {formatCompactDuration(progress.spentMinutes)} /{" "}
                            {formatCompactDuration(progress.estimateMinutes)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </PageShell>
  );
}
