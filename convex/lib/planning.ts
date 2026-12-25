// Shared pure planning, progress, My Day, exam countdown, and rescheduling helpers.
// Zero Convex runtime imports so both `convex/` and `src/` can reuse this module.

import { addDaysYmd, diffDaysYmd } from "./dates";

export interface SubTaskLinkLike {
  label?: string;
  url: string;
}

export interface SubTaskLike {
  id: string;
  title: string;
  done: boolean;
  completedAt?: number;
  estimateMinutes?: number;
  plannedDate?: string;
  plannedStartTime?: string;
  focusDate?: string;
  focusOrder?: number;
  dismissedDate?: string;
  notes?: string;
  links?: SubTaskLinkLike[];
}

export interface TodoPlanningLike {
  _id: string;
  title: string;
  category?: string;
  completed?: boolean;
  dueDate?: string;
  highPriority?: boolean;
  subTasks?: SubTaskLike[];
  manualProgress?: number;
  estimateMinutes?: number;
  moduleId?: string;
  moduleName?: string;
  examId?: string;
  focusDate?: string;
  focusOrder?: number;
  snoozedUntil?: string;
  createdAt?: number;
}

export interface SessionLike {
  _id?: string;
  date?: string;
  minutes: number;
  topic: string;
  taskId?: string;
  subTaskId?: string;
}

export interface BlockedRangeLike {
  id: string;
  startDate: string;
  endDate: string;
  label: string;
}

export interface DailyBudgetEntry {
  date: string;
  minutes: number;
}

export interface PlanningConfigLike {
  defaultDailyBudgetMinutes?: number | null;
  dailyBudgets?: DailyBudgetEntry[];
  blockedRanges?: BlockedRangeLike[];
  autoFillPlannedToMyDay?: boolean;
}

export interface ExamLike {
  _id: string;
  moduleId?: string;
  title: string;
  date: string;
  time?: string;
  endTime?: string;
  location?: string;
  notes?: string;
}

export interface SpentTotals {
  minutes: number;
  sessionCount: number;
}

export interface AggregatedSpent {
  byTask: Map<string, SpentTotals>;
  bySubTask: Map<string, SpentTotals>;
}

export interface ProjectProgress {
  progressPercent: number | null;
  stepPercent: number | null;
  effortPercent: number | null;
  completedSteps: number;
  totalSteps: number;
  spentMinutes: number;
  estimateMinutes: number | null;
  remainingMinutes: number | null;
  allStepsDone: boolean;
}

export type MyDayEntry<T extends TodoPlanningLike = TodoPlanningLike> =
  | {
      kind: "task";
      key: string;
      taskId: string;
      todo: T;
      focusOrder?: number;
    }
  | {
      kind: "subtask";
      key: string;
      taskId: string;
      subTaskId: string;
      todo: T;
      subTask: SubTaskLike;
      autoFilled: boolean;
      focusOrder?: number;
    };

export interface BehindScheduleItem {
  subTaskId: string;
  title: string;
  plannedDate: string;
  daysBehind: number;
  estimateMinutes: number | null;
}

export interface BehindScheduleGroup {
  taskId: string;
  title: string;
  moduleName?: string;
  earliestPlannedDate: string;
  daysBehind: number;
  backlogMinutes: number;
  items: BehindScheduleItem[];
}

export interface BehindScheduleSummary {
  totalCount: number;
  totalMinutes: number;
  groups: BehindScheduleGroup[];
}

export interface ExamCountdown {
  examId: string;
  title: string;
  date: string;
  time?: string;
  endTime?: string;
  location?: string;
  notes?: string;
  moduleId?: string;
  daysLeft: number;
  studyDaysLeft: number;
  linkedTaskCount: number;
  remainingMinutes: number;
  behindCount: number;
  maxDaysBehind: number;
  requiredMinutesPerDay: number;
}

export interface RescheduleMove {
  id: string;
  taskTitle: string;
  subTaskId: string;
  subTaskTitle: string;
  fromDate: string | null;
  toDate: string;
  minutes: number;
}

export interface ReschedulePlanOptions {
  todos: TodoPlanningLike[];
  spent: AggregatedSpent;
  today: string;
  startDate?: string;
  taskId?: string;
  scope?: "behind_only" | "all_incomplete";
  deadlineDate?: string;
  dailyBudgetMinutes?: number;
  planning?: PlanningConfigLike;
}

export interface ReschedulePlanResult {
  moves: RescheduleMove[];
  unchangedCount: number;
  totalMinutesScheduled: number;
  availableStudyDays: number;
  totalCapacityMinutes: number;
  deficitMinutes: number;
  requiredMinutesPerDay: number;
  overCapacity: boolean;
}

const DEFAULT_FALLBACK_SUBTASK_MINUTES = 30;
const MIN_OVERSPENT_SLOT_MINUTES = 15;
const DEFAULT_FALLBACK_BUDGET_MINUTES = 120;
const MAX_PLANNING_HORIZON_DAYS = 180;
const MAX_COUNT_DAYS = 1000;

export function subTaskSpentKey(taskId: string, subTaskId: string): string {
  return `${taskId}::${subTaskId}`;
}

function positiveEstimate(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

function isSnoozed(todo: TodoPlanningLike, today: string): boolean {
  return Boolean(todo.snoozedUntil && todo.snoozedUntil > today);
}

/**
 * If any sub-task carries a positive estimate, return the sum of sub-task
 * estimates; otherwise fall back to the parent task's estimate.
 */
export function effectiveTodoEstimate(todo: TodoPlanningLike): number | null {
  const subTasks = todo.subTasks ?? [];
  let subSum = 0;
  let hasSubEst = false;
  for (const st of subTasks) {
    const est = positiveEstimate(st.estimateMinutes);
    if (est > 0) {
      subSum += est;
      hasSubEst = true;
    }
  }
  if (hasSubEst) return Math.round(subSum);
  const parentEst = positiveEstimate(todo.estimateMinutes);
  return parentEst > 0 ? Math.round(parentEst) : null;
}

export function aggregateSpent(sessions: SessionLike[]): AggregatedSpent {
  const byTask = new Map<string, SpentTotals>();
  const bySubTask = new Map<string, SpentTotals>();

  for (const s of sessions) {
    if (!s.taskId || s.topic === "Break") continue;
    const mins = Math.round(Math.max(0, s.minutes));

    const taskEntry = byTask.get(s.taskId) ?? { minutes: 0, sessionCount: 0 };
    taskEntry.minutes += mins;
    taskEntry.sessionCount += 1;
    byTask.set(s.taskId, taskEntry);

    if (s.subTaskId) {
      const key = subTaskSpentKey(s.taskId, s.subTaskId);
      const subEntry = bySubTask.get(key) ?? { minutes: 0, sessionCount: 0 };
      subEntry.minutes += mins;
      subEntry.sessionCount += 1;
      bySubTask.set(key, subEntry);
    }
  }

  return { byTask, bySubTask };
}

export function computeSubTaskProgress(
  subTask: Pick<SubTaskLike, "done" | "estimateMinutes">,
  spentMinutes: number,
): number {
  if (subTask.done) return 100;
  const est = positiveEstimate(subTask.estimateMinutes);
  if (est > 0) {
    return Math.min(95, Math.round((Math.max(0, spentMinutes) / est) * 100));
  }
  return 0;
}

export function computeProjectProgress(
  todo: TodoPlanningLike,
  spent?: AggregatedSpent,
): ProjectProgress {
  const subTasks = todo.subTasks ?? [];
  const totalSteps = subTasks.length;
  const completedSteps = subTasks.filter((s) => s.done).length;
  const allStepsDone = totalSteps > 0 && completedSteps === totalSteps;
  const spentMinutes = spent?.byTask.get(todo._id)?.minutes ?? 0;

  let estTotal = 0;
  let subCredit = 0;
  let sumSubTaskSpent = 0;
  let rawSubRemaining = 0;

  for (const st of subTasks) {
    const est = positiveEstimate(st.estimateMinutes);
    const subSpent = spent?.bySubTask.get(subTaskSpentKey(todo._id, st.id))?.minutes ?? 0;
    sumSubTaskSpent += subSpent;
    if (est > 0) {
      estTotal += est;
      if (st.done) {
        subCredit += est;
      } else {
        subCredit += Math.min(subSpent, est * 0.95);
        rawSubRemaining += Math.max(0, est - subSpent);
      }
    }
  }

  const unattributedSpent = Math.max(0, spentMinutes - sumSubTaskSpent);
  const parentEst = positiveEstimate(todo.estimateMinutes);
  const estimateMinutes = estTotal > 0 ? Math.round(estTotal) : parentEst > 0 ? Math.round(parentEst) : null;

  let remainingMinutes: number | null;
  if (estTotal > 0) {
    remainingMinutes = allStepsDone || todo.completed
      ? 0
      : Math.round(Math.max(0, rawSubRemaining - unattributedSpent));
  } else if (estimateMinutes !== null) {
    remainingMinutes = allStepsDone || todo.completed
      ? 0
      : Math.round(Math.max(0, estimateMinutes - spentMinutes));
  } else {
    remainingMinutes = null;
  }

  if (todo.category !== "project" && totalSteps === 0) {
    return {
      progressPercent: null,
      stepPercent: null,
      effortPercent: null,
      completedSteps: 0,
      totalSteps: 0,
      spentMinutes,
      estimateMinutes,
      remainingMinutes,
      allStepsDone: false,
    };
  }

  const stepPercent =
    totalSteps > 0
      ? Math.round((completedSteps / totalSteps) * 100)
      : typeof todo.manualProgress === "number"
        ? todo.manualProgress
        : null;

  let effortPercent: number | null = null;
  let progressPercent: number | null = null;

  if (allStepsDone) {
    effortPercent = 100;
    progressPercent = 100;
  } else if (estTotal > 0) {
    const credited = Math.min(estTotal * 0.95, subCredit + unattributedSpent);
    effortPercent = Math.min(95, Math.round((credited / estTotal) * 100));
    progressPercent = effortPercent;
  } else if (totalSteps > 0) {
    if (parentEst > 0 && spentMinutes > 0) {
      effortPercent = Math.min(95, Math.round((spentMinutes / parentEst) * 100));
      progressPercent = Math.max(stepPercent ?? 0, effortPercent);
    } else {
      progressPercent = stepPercent;
    }
  } else {
    effortPercent =
      parentEst > 0 ? Math.min(95, Math.round((spentMinutes / parentEst) * 100)) : null;
    progressPercent =
      typeof todo.manualProgress === "number" ? todo.manualProgress : effortPercent;
  }

  return {
    progressPercent,
    stepPercent,
    effortPercent,
    completedSteps,
    totalSteps,
    spentMinutes,
    estimateMinutes,
    remainingMinutes,
    allStepsDone,
  };
}

export function isSubTaskInMyDay(
  todo: TodoPlanningLike,
  subTask: SubTaskLike,
  today: string,
  autoFillPlanned = true,
): boolean {
  if (todo.completed || subTask.done || isSnoozed(todo, today)) return false;
  if (subTask.focusDate === today) return true;
  return Boolean(
    autoFillPlanned &&
      subTask.plannedDate === today &&
      subTask.dismissedDate !== today,
  );
}

export function selectMyDayEntries<T extends TodoPlanningLike>(
  todos: T[],
  today: string,
  autoFillPlanned = true,
): MyDayEntry<T>[] {
  const entries: Array<{ entry: MyDayEntry<T>; subIndex: number; orderIndex: number }> = [];

  for (let i = 0; i < todos.length; i++) {
    const todo = todos[i];
    if (todo.completed || isSnoozed(todo, today)) continue;

    const subTasks = todo.subTasks ?? [];
    let hasSubInMyDay = false;
    for (let j = 0; j < subTasks.length; j++) {
      const st = subTasks[j];
      if (!isSubTaskInMyDay(todo, st, today, autoFillPlanned)) continue;
      hasSubInMyDay = true;
      const explicit = st.focusDate === today;
      entries.push({
        entry: {
          kind: "subtask",
          key: subTaskSpentKey(todo._id, st.id),
          taskId: todo._id,
          subTaskId: st.id,
          todo,
          subTask: st,
          autoFilled: !explicit,
          focusOrder: explicit ? st.focusOrder : undefined,
        },
        subIndex: j,
        orderIndex: i,
      });
    }

    if (!hasSubInMyDay && todo.focusDate === today) {
      entries.push({
        entry: {
          kind: "task",
          key: todo._id,
          taskId: todo._id,
          todo,
          focusOrder: todo.focusOrder,
        },
        subIndex: -1,
        orderIndex: i,
      });
    }
  }

  entries.sort((a, b) => {
    const aHasOrder = typeof a.entry.focusOrder === "number";
    const bHasOrder = typeof b.entry.focusOrder === "number";
    if (aHasOrder && bHasOrder) {
      return (a.entry.focusOrder as number) - (b.entry.focusOrder as number);
    }
    if (aHasOrder) return -1;
    if (bHasOrder) return 1;

    const aAuto = a.entry.kind === "subtask" && a.entry.autoFilled;
    const bAuto = b.entry.kind === "subtask" && b.entry.autoFilled;
    if (aAuto !== bAuto) return aAuto ? 1 : -1;

    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return a.subIndex - b.subIndex;
  });

  return entries.map((e) => e.entry);
}

export function selectCarryOverEntries<T extends TodoPlanningLike>(
  todos: T[],
  today: string,
): MyDayEntry<T>[] {
  const entries: MyDayEntry<T>[] = [];

  for (const todo of todos) {
    if (todo.completed || isSnoozed(todo, today)) continue;
    const subTasks = todo.subTasks ?? [];
    let hasCarrySub = false;
    for (const st of subTasks) {
      if (st.done || !st.focusDate || st.focusDate >= today) continue;
      hasCarrySub = true;
      entries.push({
        kind: "subtask",
        key: subTaskSpentKey(todo._id, st.id),
        taskId: todo._id,
        subTaskId: st.id,
        todo,
        subTask: st,
        autoFilled: false,
        focusOrder: st.focusOrder,
      });
    }
    if (!hasCarrySub && todo.focusDate && todo.focusDate < today) {
      entries.push({
        kind: "task",
        key: todo._id,
        taskId: todo._id,
        todo,
        focusOrder: todo.focusOrder,
      });
    }
  }

  return entries.sort((a, b) => {
    const aDate = a.kind === "subtask" ? (a.subTask.focusDate ?? "") : (a.todo.focusDate ?? "");
    const bDate = b.kind === "subtask" ? (b.subTask.focusDate ?? "") : (b.todo.focusDate ?? "");
    if (aDate !== bDate) return aDate.localeCompare(bDate);
    return (a.focusOrder ?? Infinity) - (b.focusOrder ?? Infinity);
  });
}

export function computeBehindSchedule(
  todos: TodoPlanningLike[],
  today: string,
): BehindScheduleSummary {
  const groups: BehindScheduleGroup[] = [];
  let totalCount = 0;
  let totalMinutes = 0;

  for (const todo of todos) {
    if (todo.completed || isSnoozed(todo, today)) continue;
    const subTasks = todo.subTasks ?? [];
    const items: BehindScheduleItem[] = [];
    let earliest = "";
    let maxBehind = 0;
    let backlogMinutes = 0;

    for (const st of subTasks) {
      if (st.done || !st.plannedDate || st.plannedDate >= today) continue;
      const daysBehind = diffDaysYmd(st.plannedDate, today);
      const est = positiveEstimate(st.estimateMinutes);
      items.push({
        subTaskId: st.id,
        title: st.title,
        plannedDate: st.plannedDate,
        daysBehind,
        estimateMinutes: est > 0 ? Math.round(est) : null,
      });
      if (!earliest || st.plannedDate < earliest) earliest = st.plannedDate;
      if (daysBehind > maxBehind) maxBehind = daysBehind;
      backlogMinutes += est > 0 ? Math.round(est) : 0;
    }

    if (items.length === 0) continue;
    items.sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
    totalCount += items.length;
    totalMinutes += backlogMinutes;
    groups.push({
      taskId: todo._id,
      title: todo.title,
      moduleName: todo.moduleName,
      earliestPlannedDate: earliest,
      daysBehind: maxBehind,
      backlogMinutes,
      items,
    });
  }

  groups.sort(
    (a, b) => b.daysBehind - a.daysBehind || b.backlogMinutes - a.backlogMinutes,
  );

  return { totalCount, totalMinutes, groups };
}

export interface PlannedWorkItem {
  kind: "subtask" | "task";
  key: string; // `${taskId}::${subTaskId}` or taskId
  taskId: string;
  subTaskId?: string;
  title: string;
  parentTitle?: string;
  moduleId?: string;
  moduleName?: string;
  examId?: string;
  date: string; // YYYY-MM-DD
  plannedStartTime?: string; // HH:MM (optional hourly time-block)
  done: boolean;
  estimateMinutes: number | null;
  spentMinutes: number;
  remainingMinutes: number; // 0 if done; else max(0, est - spent) or 0 if unestimated
  hasEstimate: boolean;
  inMyDay: boolean;
  notes?: string;
  links?: SubTaskLinkLike[];
}

export interface StudyPlanDay {
  date: string;
  isToday: boolean;
  isPast: boolean;
  isBlocked: boolean;
  blockedLabel?: string;
  budgetMinutes: number;
  plannedMinutes: number; // remaining minutes of incomplete filtered items on this day
  allProjectsPlannedMinutes: number; // remaining minutes across ALL todos on this day
  otherProjectsPlannedMinutes: number; // max(0, allProjectsPlannedMinutes - plannedMinutes)
  completedMinutes: number; // estimate (or spent) of completed items on this day
  unestimatedCount: number; // count of incomplete filtered items without estimateMinutes
  overBudgetMinutes: number; // budgetMinutes > 0 ? max(0, allProjectsPlannedMinutes - budgetMinutes) : 0
  exams: ExamLike[];
  items: PlannedWorkItem[];
}

export function getBlockedRangeForDate(
  date: string,
  blockedRanges: BlockedRangeLike[] = [],
): BlockedRangeLike | null {
  for (const range of blockedRanges) {
    if (date >= range.startDate && date <= range.endDate) return range;
  }
  return null;
}

export function isDateBlocked(
  date: string,
  blockedRanges: BlockedRangeLike[] = [],
): boolean {
  return getBlockedRangeForDate(date, blockedRanges) !== null;
}

/** Counts non-blocked study days in `[startDate, endDate)` (excludes exam day). */
export function countAvailableStudyDays(
  startDate: string,
  endDate: string,
  blockedRanges: BlockedRangeLike[] = [],
): number {
  if (startDate >= endDate) return 0;
  let count = 0;
  let cursor = startDate;
  for (let i = 0; i < MAX_COUNT_DAYS && cursor < endDate; i++) {
    if (!isDateBlocked(cursor, blockedRanges)) count++;
    cursor = addDaysYmd(cursor, 1);
  }
  return count;
}

export function getEffectiveDailyBudget(
  planning: PlanningConfigLike | undefined | null,
  date: string,
): number {
  const override = planning?.dailyBudgets?.find((b) => b.date === date);
  if (override && Number.isFinite(override.minutes) && override.minutes >= 0) {
    return Math.round(override.minutes);
  }
  const fallback = planning?.defaultDailyBudgetMinutes;
  if (typeof fallback === "number" && Number.isFinite(fallback) && fallback >= 0) {
    return Math.round(fallback);
  }
  return 0;
}

export function computeExamCountdowns(
  exams: ExamLike[],
  todos: TodoPlanningLike[],
  spent: AggregatedSpent,
  planning: PlanningConfigLike | undefined | null,
  today: string,
): ExamCountdown[] {
  const blockedRanges = planning?.blockedRanges ?? [];
  const activeTodos = todos.filter((t) => !t.completed);

  return exams
    .filter((exam) => exam.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
    .map((exam) => {
      const linked = activeTodos.filter(
        (t) =>
          t.examId === exam._id ||
          (!t.examId && Boolean(exam.moduleId) && t.moduleId === exam.moduleId),
      );

      let remainingMinutes = 0;
      let behindCount = 0;
      let maxDaysBehind = 0;

      for (const todo of linked) {
        const progress = computeProjectProgress(todo, spent);
        remainingMinutes += progress.remainingMinutes ?? 0;
        for (const st of todo.subTasks ?? []) {
          if (st.done || !st.plannedDate || st.plannedDate >= today) continue;
          behindCount++;
          const d = diffDaysYmd(st.plannedDate, today);
          if (d > maxDaysBehind) maxDaysBehind = d;
        }
      }

      const daysLeft = diffDaysYmd(today, exam.date);
      const studyDaysLeft = countAvailableStudyDays(today, exam.date, blockedRanges);
      const requiredMinutesPerDay =
        studyDaysLeft > 0
          ? Math.ceil(remainingMinutes / studyDaysLeft)
          : remainingMinutes;

      return {
        examId: exam._id,
        title: exam.title,
        date: exam.date,
        time: exam.time,
        endTime: exam.endTime,
        location: exam.location,
        notes: exam.notes,
        moduleId: exam.moduleId,
        daysLeft,
        studyDaysLeft,
        linkedTaskCount: linked.length,
        remainingMinutes: Math.round(remainingMinutes),
        behindCount,
        maxDaysBehind,
        requiredMinutesPerDay,
      };
    });
}

function subTaskDurationForPlanning(
  taskId: string,
  subTask: SubTaskLike,
  spent: AggregatedSpent,
): number {
  const est = positiveEstimate(subTask.estimateMinutes);
  if (est <= 0) return DEFAULT_FALLBACK_SUBTASK_MINUTES;
  const subSpent = spent.bySubTask.get(subTaskSpentKey(taskId, subTask.id))?.minutes ?? 0;
  if (subSpent < est) return Math.round(Math.max(1, est - subSpent));
  return MIN_OVERSPENT_SLOT_MINUTES;
}

export function planReschedule(
  options: ReschedulePlanOptions,
): ReschedulePlanResult {
  const startDate = options.startDate ?? options.today;
  const scope = options.scope ?? (options.taskId ? "all_incomplete" : "behind_only");
  const planning = options.planning;
  const blockedRanges = planning?.blockedRanges ?? [];
  const fallbackBudget =
    typeof options.dailyBudgetMinutes === "number" && options.dailyBudgetMinutes > 0
      ? Math.round(options.dailyBudgetMinutes)
      : DEFAULT_FALLBACK_BUDGET_MINUTES;

  const budgetForDay = (date: string): number => {
    const configured = getEffectiveDailyBudget(planning, date);
    return configured > 0 ? configured : fallbackBudget;
  };

  interface TargetItem {
    todo: TodoPlanningLike;
    subTask: SubTaskLike;
    subIndex: number;
    duration: number;
  }

  const targetKeys = new Set<string>();
  const targets: TargetItem[] = [];

  for (const todo of options.todos) {
    if (todo.completed) continue;
    if (options.taskId) {
      if (todo._id !== options.taskId) continue;
    } else if (scope === "behind_only" && isSnoozed(todo, startDate)) {
      continue;
    }

    const subTasks = todo.subTasks ?? [];
    for (let j = 0; j < subTasks.length; j++) {
      const st = subTasks[j];
      if (st.done) continue;
      if (scope === "behind_only" && (!st.plannedDate || st.plannedDate >= startDate)) {
        continue;
      }
      targetKeys.add(subTaskSpentKey(todo._id, st.id));
      targets.push({
        todo,
        subTask: st,
        subIndex: j,
        duration: subTaskDurationForPlanning(todo._id, st, options.spent),
      });
    }
  }

  targets.sort((a, b) => {
    const aDate = a.subTask.plannedDate;
    const bDate = b.subTask.plannedDate;
    if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
    if (aDate && !bDate) return -1;
    if (!aDate && bDate) return 1;
    if (a.todo._id !== b.todo._id) return a.todo._id.localeCompare(b.todo._id);
    return a.subIndex - b.subIndex;
  });

  if (targets.length === 0) {
    const availableStudyDays = options.deadlineDate
      ? countAvailableStudyDays(startDate, options.deadlineDate, blockedRanges)
      : 0;
    return {
      moves: [],
      unchangedCount: 0,
      totalMinutesScheduled: 0,
      availableStudyDays,
      totalCapacityMinutes: 0,
      deficitMinutes: 0,
      requiredMinutesPerDay: 0,
      overCapacity: false,
    };
  }

  // Existing load on future days from non-target incomplete sub-tasks.
  const existingLoad = new Map<string, number>();
  for (const todo of options.todos) {
    if (todo.completed) continue;
    for (const st of todo.subTasks ?? []) {
      if (st.done || !st.plannedDate || st.plannedDate < startDate) continue;
      const key = subTaskSpentKey(todo._id, st.id);
      if (targetKeys.has(key)) continue;
      const dur = subTaskDurationForPlanning(todo._id, st, options.spent);
      existingLoad.set(st.plannedDate, (existingLoad.get(st.plannedDate) ?? 0) + dur);
    }
  }

  // Build candidate study days.
  const candidateDays: string[] = [];
  const hasDeadline = Boolean(options.deadlineDate);
  if (options.deadlineDate) {
    let cursor = startDate;
    for (let i = 0; i < MAX_COUNT_DAYS && cursor < options.deadlineDate; i++) {
      if (!isDateBlocked(cursor, blockedRanges)) candidateDays.push(cursor);
      cursor = addDaysYmd(cursor, 1);
    }
  } else {
    let cursor = startDate;
    for (let i = 0; i < MAX_PLANNING_HORIZON_DAYS; i++) {
      if (!isDateBlocked(cursor, blockedRanges)) candidateDays.push(cursor);
      cursor = addDaysYmd(cursor, 1);
    }
  }

  const assignedLoad = new Map<string, number>();
  const totalLoadFor = (day: string) =>
    (existingLoad.get(day) ?? 0) + (assignedLoad.get(day) ?? 0);

  const moves: RescheduleMove[] = [];
  let unchangedCount = 0;
  let totalMinutesScheduled = 0;
  let overCapacity = false;
  let furthestDay = "";

  for (const item of targets) {
    totalMinutesScheduled += item.duration;

    let chosenDay: string | null = null;
    if (candidateDays.length > 0) {
      // Earliest day that fits within budget.
      for (const day of candidateDays) {
        if (totalLoadFor(day) + item.duration <= budgetForDay(day)) {
          chosenDay = day;
          break;
        }
      }

      // If a single step exceeds an empty day's budget (or no day has room without a deadline),
      // place on the earliest day with no target work yet so it never gets stuck.
      if (!chosenDay && !hasDeadline) {
        chosenDay =
          candidateDays.find((d) => (assignedLoad.get(d) ?? 0) === 0 && (existingLoad.get(d) ?? 0) === 0) ??
          candidateDays[candidateDays.length - 1];
      }

      // With a hard deadline and no free budget left, balance onto the least-loaded study day.
      if (!chosenDay && hasDeadline) {
        overCapacity = true;
        let bestDay = candidateDays[0];
        let bestLoad = totalLoadFor(bestDay);
        for (let i = 1; i < candidateDays.length; i++) {
          const day = candidateDays[i];
          const load = totalLoadFor(day);
          if (load < bestLoad) {
            bestDay = day;
            bestLoad = load;
          }
        }
        chosenDay = bestDay;
      }
    } else {
      overCapacity = true;
      chosenDay = startDate;
    }

    const resolvedDay = chosenDay ?? startDate;
    assignedLoad.set(resolvedDay, (assignedLoad.get(resolvedDay) ?? 0) + item.duration);
    if (!furthestDay || resolvedDay > furthestDay) furthestDay = resolvedDay;

    const fromDate = item.subTask.plannedDate ?? null;
    if (fromDate === resolvedDay) {
      unchangedCount++;
    } else {
      moves.push({
        id: item.todo._id,
        taskTitle: item.todo.title,
        subTaskId: item.subTask.id,
        subTaskTitle: item.subTask.title,
        fromDate,
        toDate: resolvedDay,
        minutes: item.duration,
      });
    }
  }

  const windowDays = hasDeadline
    ? candidateDays
    : candidateDays.filter((d) => !furthestDay || d <= furthestDay);

  const availableStudyDays = windowDays.length;
  let totalCapacityMinutes = 0;
  let existingLoadInWindow = 0;
  for (const day of windowDays) {
    const existing = existingLoad.get(day) ?? 0;
    existingLoadInWindow += existing;
    totalCapacityMinutes += Math.max(0, budgetForDay(day) - existing);
  }

  const deficitMinutes = Math.max(0, totalMinutesScheduled - totalCapacityMinutes);
  if (deficitMinutes > 0 && hasDeadline) overCapacity = true;
  const requiredMinutesPerDay =
    availableStudyDays > 0
      ? Math.ceil((totalMinutesScheduled + existingLoadInWindow) / availableStudyDays)
      : totalMinutesScheduled;

  return {
    moves,
    unchangedCount,
    totalMinutesScheduled,
    availableStudyDays,
    totalCapacityMinutes,
    deficitMinutes,
    requiredMinutesPerDay,
    overCapacity,
  };
}

const MAX_STUDY_PLAN_DAYS = 95;
const DEFAULT_HORIZON_DAYS = 13;
const MAX_HORIZON_DAYS = 90;

function matchesExamLink(
  todo: TodoPlanningLike,
  examId: string,
  exam?: ExamLike,
): boolean {
  return (
    todo.examId === examId ||
    (!todo.examId && Boolean(exam?.moduleId) && todo.moduleId === exam?.moduleId)
  );
}

function matchesPlanFilter(
  todo: TodoPlanningLike,
  filterExamId: string | undefined,
  filterModuleId: string | undefined,
  examById: Map<string, ExamLike>,
): boolean {
  if (filterExamId && !matchesExamLink(todo, filterExamId, examById.get(filterExamId))) {
    return false;
  }
  if (filterModuleId && todo.moduleId !== filterModuleId) {
    return false;
  }
  return true;
}

function comparePlannedItems(a: PlannedWorkItem, b: PlannedWorkItem): number {
  if (a.done !== b.done) return a.done ? 1 : -1;
  const aTime = a.plannedStartTime;
  const bTime = b.plannedStartTime;
  if (aTime && bTime && aTime !== bTime) return aTime.localeCompare(bTime);
  if (aTime && !bTime) return -1;
  if (!aTime && bTime) return 1;
  return a.title.localeCompare(b.title);
}

function toSubTaskPlannedItem(
  todo: TodoPlanningLike,
  st: SubTaskLike,
  spent: AggregatedSpent,
  date: string,
  today: string,
  autoFillPlanned: boolean,
): PlannedWorkItem {
  const est = positiveEstimate(st.estimateMinutes);
  const hasEstimate = est > 0;
  const estimateMinutes = hasEstimate ? Math.round(est) : null;
  const spentMinutes =
    spent.bySubTask.get(subTaskSpentKey(todo._id, st.id))?.minutes ?? 0;
  const remainingMinutes = st.done
    ? 0
    : hasEstimate
      ? Math.max(0, Math.round(est) - spentMinutes)
      : 0;
  return {
    kind: "subtask",
    key: subTaskSpentKey(todo._id, st.id),
    taskId: todo._id,
    subTaskId: st.id,
    title: st.title,
    parentTitle: todo.title,
    moduleId: todo.moduleId,
    moduleName: todo.moduleName,
    examId: todo.examId,
    date,
    plannedStartTime: st.plannedStartTime,
    done: st.done,
    estimateMinutes,
    spentMinutes,
    remainingMinutes,
    hasEstimate,
    inMyDay: isSubTaskInMyDay(todo, st, today, autoFillPlanned),
    notes: st.notes,
    links: st.links,
  };
}

export function selectPlannedWorkForDate(
  todos: TodoPlanningLike[],
  spent: AggregatedSpent,
  date: string,
  today: string,
  autoFillPlanned = true,
): PlannedWorkItem[] {
  const items: PlannedWorkItem[] = [];

  for (const todo of todos) {
    if (!todo.completed && isSnoozed(todo, date)) continue;
    const subTasks = todo.subTasks ?? [];

    if (subTasks.length > 0) {
      for (const st of subTasks) {
        if (st.plannedDate !== date) continue;
        items.push(
          toSubTaskPlannedItem(todo, st, spent, date, today, autoFillPlanned),
        );
      }
      continue;
    }

    if (todo.dueDate === date || todo.focusDate === date) {
      const est = positiveEstimate(todo.estimateMinutes);
      const hasEstimate = est > 0;
      const estimateMinutes = hasEstimate ? Math.round(est) : null;
      const spentMinutes = spent.byTask.get(todo._id)?.minutes ?? 0;
      const done = Boolean(todo.completed);
      const remainingMinutes = done
        ? 0
        : hasEstimate
          ? Math.max(0, Math.round(est) - spentMinutes)
          : 0;
      items.push({
        kind: "task",
        key: todo._id,
        taskId: todo._id,
        title: todo.title,
        moduleId: todo.moduleId,
        moduleName: todo.moduleName,
        examId: todo.examId,
        date,
        done,
        estimateMinutes,
        spentMinutes,
        remainingMinutes,
        hasEstimate,
        inMyDay: !done && !isSnoozed(todo, today) && todo.focusDate === today,
      });
    }
  }

  return items.sort(comparePlannedItems);
}

export function selectUnscheduledSubTasks(
  todos: TodoPlanningLike[],
  spent: AggregatedSpent,
  today: string,
  filters?: { examId?: string; moduleId?: string; exams?: ExamLike[] },
): PlannedWorkItem[] {
  const examById = new Map((filters?.exams ?? []).map((e) => [e._id, e]));
  const items: PlannedWorkItem[] = [];

  for (const todo of todos) {
    if (todo.completed || isSnoozed(todo, today)) continue;
    if (!matchesPlanFilter(todo, filters?.examId, filters?.moduleId, examById)) {
      continue;
    }
    for (const st of todo.subTasks ?? []) {
      if (st.done || st.plannedDate) continue;
      items.push(toSubTaskPlannedItem(todo, st, spent, "", today, true));
    }
  }

  return items;
}

export function computeDefaultPlanHorizon(
  exams: ExamLike[],
  todos: TodoPlanningLike[],
  today: string,
): { startDate: string; endDate: string } {
  const minEnd = addDaysYmd(today, DEFAULT_HORIZON_DAYS);
  const maxEnd = addDaysYmd(today, MAX_HORIZON_DAYS);
  let endDate = minEnd;

  for (const exam of exams) {
    if (exam.date >= today && exam.date > endDate) {
      endDate = exam.date;
    }
  }

  for (const todo of todos) {
    if (todo.completed) continue;
    for (const st of todo.subTasks ?? []) {
      if (!st.done && st.plannedDate && st.plannedDate >= today && st.plannedDate > endDate) {
        endDate = st.plannedDate;
      }
    }
  }

  if (endDate > maxEnd) endDate = maxEnd;
  return { startDate: today, endDate };
}

export function buildStudyPlanDays(options: {
  startDate: string;
  endDate: string;
  todos: TodoPlanningLike[];
  exams: ExamLike[];
  spent: AggregatedSpent;
  planning?: PlanningConfigLike | null;
  today: string;
  filterExamId?: string;
  filterModuleId?: string;
}): StudyPlanDay[] {
  const {
    startDate,
    endDate,
    todos,
    exams,
    spent,
    planning,
    today,
    filterExamId,
    filterModuleId,
  } = options;

  if (startDate > endDate) return [];

  const blockedRanges = planning?.blockedRanges ?? [];
  const autoFillPlanned = planning?.autoFillPlannedToMyDay ?? true;
  const hasFilter = Boolean(filterExamId || filterModuleId);
  const examById = new Map(exams.map((e) => [e._id, e]));
  const todoById = new Map(todos.map((t) => [t._id, t]));
  const examsByDate = new Map<string, ExamLike[]>();
  for (const exam of exams) {
    const list = examsByDate.get(exam.date) ?? [];
    list.push(exam);
    examsByDate.set(exam.date, list);
  }

  const days: StudyPlanDay[] = [];
  let cursor = startDate;
  for (let i = 0; i < MAX_STUDY_PLAN_DAYS && cursor <= endDate; i++) {
    const blockedRange = getBlockedRangeForDate(cursor, blockedRanges);
    const budgetMinutes = getEffectiveDailyBudget(planning, cursor);
    const allItems = selectPlannedWorkForDate(
      todos,
      spent,
      cursor,
      today,
      autoFillPlanned,
    );
    const filteredItems = hasFilter
      ? allItems.filter((item) => {
          const todo = todoById.get(item.taskId);
          return todo
            ? matchesPlanFilter(todo, filterExamId, filterModuleId, examById)
            : false;
        })
      : allItems;

    let allProjectsPlannedMinutes = 0;
    for (const item of allItems) {
      if (!item.done) allProjectsPlannedMinutes += item.remainingMinutes;
    }

    let plannedMinutes = 0;
    let completedMinutes = 0;
    let unestimatedCount = 0;
    for (const item of filteredItems) {
      if (item.done) {
        completedMinutes += item.estimateMinutes ?? item.spentMinutes;
      } else {
        plannedMinutes += item.remainingMinutes;
        if (!item.hasEstimate) unestimatedCount++;
      }
    }

    const otherProjectsPlannedMinutes = Math.max(
      0,
      allProjectsPlannedMinutes - plannedMinutes,
    );
    const overBudgetMinutes =
      budgetMinutes > 0
        ? Math.max(0, allProjectsPlannedMinutes - budgetMinutes)
        : 0;

    days.push({
      date: cursor,
      isToday: cursor === today,
      isPast: cursor < today,
      isBlocked: blockedRange !== null,
      blockedLabel: blockedRange?.label,
      budgetMinutes,
      plannedMinutes,
      allProjectsPlannedMinutes,
      otherProjectsPlannedMinutes,
      completedMinutes,
      unestimatedCount,
      overBudgetMinutes,
      exams: examsByDate.get(cursor) ?? [],
      items: filteredItems,
    });

    cursor = addDaysYmd(cursor, 1);
  }

  return days;
}
