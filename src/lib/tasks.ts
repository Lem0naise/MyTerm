import {
  computeProjectProgress,
  selectMyDayEntries,
  type AggregatedSpent,
} from "../../convex/lib/planning";
import { addDaysLocal, getTodayLocal, startOfWeekLocal } from "./date";
import type { Category, Module, Todo } from "./types";

export {
  effectiveTodoEstimate,
  computeSubTaskProgress,
  computeProjectProgress,
  isSubTaskInMyDay,
  selectMyDayEntries,
  selectCarryOverEntries,
  computeBehindSchedule,
  getBlockedRangeForDate,
  isDateBlocked,
  countAvailableStudyDays,
  getEffectiveDailyBudget,
  computeExamCountdowns,
  planReschedule,
  selectPlannedWorkForDate,
  selectUnscheduledSubTasks,
  computeDefaultPlanHorizon,
  buildStudyPlanDays,
  subTaskSpentKey,
  type MyDayEntry,
  type ProjectProgress,
  type BehindScheduleSummary,
  type ExamCountdown,
  type RescheduleMove,
  type ReschedulePlanResult,
  type PlannedWorkItem,
  type StudyPlanDay,
  type AggregatedSpent,
} from "../../convex/lib/planning";

export const CATEGORY_ORDER: Category[] = ["project", "other", "lecture_catchup"];

export const CATEGORY_META: Record<
  Category,
  {
    label: string;
    color: string;
    border: string;
    bg: string;
    accent: string;
  }
> = {
  project: {
    label: "Projects",
    color: "text-rose-500",
    border: "border-rose-100",
    bg: "bg-rose-50/40",
    accent: "bg-rose-400",
  },
  lecture_catchup: {
    label: "Catch-up",
    color: "text-lavender-500",
    border: "border-lavender-100",
    bg: "bg-lavender-50/40",
    accent: "bg-lavender-400",
  },
  other: {
    label: "Tasks",
    color: "text-stone-500",
    border: "border-stone-100",
    bg: "bg-stone-50/40",
    accent: "bg-stone-400",
  },
};

export function formatShortDate(dateStr: string): string {
  return new Date(dateStr + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

export function dayDiff(dateStr: string, from: string): number {
  return Math.round(
    (new Date(dateStr + "T12:00:00").getTime() -
      new Date(from + "T12:00:00").getTime()) /
      86400000,
  );
}

export function formatDue(dateStr: string): {
  text: string;
  overdue: boolean;
  today: boolean;
} {
  const today = getTodayLocal();
  const diff = dayDiff(dateStr, today);
  const shortDate = formatShortDate(dateStr);

  if (dateStr === today) return { text: "Today", overdue: false, today: true };
  if (diff === 1) return { text: "Tomorrow", overdue: false, today: false };
  if (diff === -1) return { text: "Yesterday", overdue: true, today: false };
  if (diff < 0) return { text: `${Math.abs(diff)}d ago`, overdue: true, today: false };
  if (diff <= 7) return { text: `${diff}d`, overdue: false, today: false };
  return { text: shortDate, overdue: false, today: false };
}

export function computeProgress(
  todo: Todo,
  spent?: AggregatedSpent,
): number | null {
  return computeProjectProgress(todo, spent).progressPercent;
}

export function effectiveCategory(todo: Todo): Category {
  return todo.category ?? "other";
}

export const ESTIMATE_PRESETS: { label: string; minutes: number }[] = [
  { label: "30m", minutes: 30 },
  { label: "1h", minutes: 60 },
  { label: "2h", minutes: 120 },
  { label: "3h", minutes: 180 },
  { label: "4h", minutes: 240 },
];

export type EstimateTier = "none" | "small" | "medium" | "large" | "xl";

/** Effort bands used to give bigger tasks more visual weight in the list. */
export function estimateTier(minutes?: number): EstimateTier {
  if (!minutes || minutes <= 0) return "none";
  if (minutes <= 30) return "small";
  if (minutes <= 90) return "medium";
  if (minutes <= 180) return "large";
  return "xl";
}

export function isSnoozed(todo: Todo, today: string): boolean {
  return !!todo.snoozedUntil && todo.snoozedUntil > today;
}

export function isFocusToday(todo: Todo, today: string): boolean {
  return todo.focusDate === today;
}

export const SNOOZE_PRESETS: { label: string; days: number }[] = [
  { label: "Tomorrow", days: 1 },
  { label: "In 3 days", days: 3 },
  { label: "Next week", days: 7 },
];

/**
 * Choose the single task most worth doing now: overdue beats due-today beats
 * soon, with priority, catch-up and stalled-project nudges. Snoozed tasks are
 * ignored.
 */
export function pickNextAction(todos: Todo[], today: string): Todo | null {
  const candidates = todos.filter((t) => !t.completed && !isSnoozed(t, today));
  if (candidates.length === 0) return null;

  const score = (t: Todo): number => {
    let s = 0;
    if (t.dueDate) {
      if (t.dueDate < today) s += 100;
      else if (t.dueDate === today) s += 70;
      else s += Math.max(0, 40 - dayDiff(t.dueDate, today) * 4);
    }
    if (t.highPriority) s += 30;
    if (t.category === "lecture_catchup") s += 10;
    const progress = computeProgress(t);
    if (progress !== null && progress > 0 && progress < 100) s += 15;
    return s;
  };

  return [...candidates].sort((a, b) => score(b) - score(a))[0] ?? null;
}

export const DEFAULT_COLORS = [
  "#f4a7b9",
  "#c4b5e3",
  "#98d9c2",
  "#f9ca76",
  "#7ec8e3",
  "#e8a87c",
  "#a7c5eb",
  "#f7cac9",
];

export type SortMode = "manual" | "dueDateAsc" | "dueDateDesc";
export type GroupBy = "category" | "module" | "date" | "none";

export interface FilterState {
  sort: SortMode;
  groupBy: GroupBy;
  moduleFilter: string;
  showCompleted: boolean;
  onlyHighPriority: boolean;
  onlyToday: boolean;
}

export const DEFAULT_FILTER: FilterState = {
  sort: "dueDateAsc",
  groupBy: "category",
  moduleFilter: "all",
  showCompleted: false,
  onlyHighPriority: false,
  onlyToday: false,
};

const SORT_MODES: SortMode[] = ["manual", "dueDateAsc", "dueDateDesc"];
const GROUP_BYS: GroupBy[] = ["category", "module", "date", "none"];

/** Accepts saved filters but drops values that no longer exist. */
export function normalizeFilter(value: unknown): FilterState {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return DEFAULT_FILTER;
  }
  const raw = value as Record<string, unknown>;
  return {
    sort: SORT_MODES.includes(raw.sort as SortMode)
      ? (raw.sort as SortMode)
      : DEFAULT_FILTER.sort,
    groupBy: GROUP_BYS.includes(raw.groupBy as GroupBy)
      ? (raw.groupBy as GroupBy)
      : DEFAULT_FILTER.groupBy,
    moduleFilter:
      typeof raw.moduleFilter === "string" ? raw.moduleFilter : "all",
    showCompleted: raw.showCompleted === true,
    onlyHighPriority: raw.onlyHighPriority === true,
    onlyToday: raw.onlyToday === true,
  };
}

export function matchesSearch(todo: Todo, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    todo.title.toLowerCase().includes(q) ||
    (todo.description?.toLowerCase().includes(q) ?? false) ||
    (todo.moduleName?.toLowerCase().includes(q) ?? false)
  );
}

/** Pending items after module/priority/due/search filters. */
export function filterPending(
  todos: Todo[],
  filter: FilterState,
  today: string,
  search = "",
): Todo[] {
  return todos.filter((t) => {
    if (t.completed) return false;
    if (filter.moduleFilter !== "all" && t.moduleId !== filter.moduleFilter) {
      return false;
    }
    if (filter.onlyHighPriority && !t.highPriority) return false;
    if (filter.onlyToday && t.dueDate !== today) return false;
    return matchesSearch(t, search);
  });
}

export function sortTodos(items: Todo[], sort: SortMode): Todo[] {
  if (sort === "manual") return items;
  return [...items].sort((a, b) => {
    const dateA = a.dueDate ?? "9999-12-31";
    const dateB = b.dueDate ?? "9999-12-31";
    if (dateA !== dateB) {
      return sort === "dueDateAsc"
        ? dateA.localeCompare(dateB)
        : dateB.localeCompare(dateA);
    }
    return a.createdAt - b.createdAt;
  });
}

/** The tasks committed to today, ordered exactly as shown in My Day. */
export function selectMyDay(todos: Todo[] | null | undefined, today: string): Todo[] {
  return (todos ?? [])
    .filter((t) => !t.completed && t.focusDate === today && !isSnoozed(t, today))
    .sort((a, b) => (a.focusOrder ?? 0) - (b.focusOrder ?? 0));
}

const byModuleName = (a: string, b: string) => {
  if (a === "Other") return 1;
  if (b === "Other") return -1;
  return a.localeCompare(b);
};

export interface CategoryGroup {
  category: Category;
  items: Todo[];
  meta: (typeof CATEGORY_META)[Category];
  moduleGroups: { name: string; color?: string; items: Todo[] }[];
}

export function groupByCategory(
  items: Todo[],
  modules: Module[] = [],
): CategoryGroup[] {
  const buckets = new Map<Category, Todo[]>();
  for (const item of items) {
    const category = effectiveCategory(item);
    const bucket = buckets.get(category);
    if (bucket) bucket.push(item);
    else buckets.set(category, [item]);
  }

  return CATEGORY_ORDER.filter((category) => buckets.has(category)).map(
    (category) => {
      const categoryItems = buckets.get(category)!;
      let moduleGroups: CategoryGroup["moduleGroups"] = [];
      if (category === "lecture_catchup") {
        const grouped = new Map<string, Todo[]>();
        for (const item of categoryItems) {
          const name = item.moduleName || "Other";
          const bucket = grouped.get(name);
          if (bucket) bucket.push(item);
          else grouped.set(name, [item]);
        }
        moduleGroups = [...grouped.entries()]
          .sort(([a], [b]) => byModuleName(a, b))
          .map(([name, groupItems]) => ({
            name,
            color: modules.find((m) => m.name === name)?.color,
            items: groupItems,
          }));
      }
      return {
        category,
        items: categoryItems,
        meta: CATEGORY_META[category],
        moduleGroups,
      };
    },
  );
}

export interface ModuleGroup {
  name: string;
  color?: string;
  items: Todo[];
}

export function groupByModule(items: Todo[], modules: Module[] = []): ModuleGroup[] {
  const grouped = new Map<string, Todo[]>();
  for (const item of items) {
    const name = item.moduleName || "Other";
    const bucket = grouped.get(name);
    if (bucket) bucket.push(item);
    else grouped.set(name, [item]);
  }
  return [...grouped.entries()]
    .sort(([a], [b]) => byModuleName(a, b))
    .map(([name, groupItems]) => ({
      name,
      color: modules.find((m) => m.name === name)?.color,
      items: groupItems,
    }));
}

export interface DateGroup {
  key: string;
  label: string;
  items: Todo[];
  defaultCollapsed: boolean;
  accentColor: string;
  labelClassName: string;
  countClassName: string;
}

export function formatWeekLabel(weekStart: string): string {
  return `Week of ${new Date(weekStart + "T12:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  })}`;
}

export function groupByDate(items: Todo[], today = getTodayLocal()): DateGroup[] {
  const thisMonday = startOfWeekLocal(today);
  const nextMonday = addDaysLocal(thisMonday, 7);

  const buckets = new Map<string, { label: string; order: number; items: Todo[] }>();

  for (const item of items) {
    let key: string;
    let label: string;
    let order: number;

    if (!item.dueDate) {
      key = "no-date";
      label = "No date";
      order = 100000;
    } else if (item.dueDate < today) {
      key = "overdue";
      label = "Overdue";
      order = -2;
    } else if (item.dueDate === today) {
      key = "today";
      label = "Today";
      order = -1;
    } else if (item.dueDate === addDaysLocal(today, 1)) {
      key = "tomorrow";
      label = "Tomorrow";
      order = 0;
    } else {
      const weekStart = startOfWeekLocal(item.dueDate);
      if (weekStart === thisMonday) {
        key = "this-week";
        label = "This week";
        order = 1;
      } else if (weekStart === nextMonday) {
        key = "next-week";
        label = "Next week";
        order = 2;
      } else {
        key = `week-${weekStart}`;
        label = formatWeekLabel(weekStart);
        order = 3 + dayDiff(weekStart, thisMonday);
      }
    }

    const bucket = buckets.get(key);
    if (bucket) bucket.items.push(item);
    else buckets.set(key, { label, order, items: [item] });
  }

  return [...buckets.entries()]
    .sort((a, b) => a[1].order - b[1].order)
    .map(([key, bucket]) => {
      const isOverdue = key === "overdue";
      const isToday = key === "today";
      return {
        key,
        label: bucket.label,
        items: [...bucket.items].sort((x, y) =>
          (x.dueDate ?? "9999-12-31").localeCompare(y.dueDate ?? "9999-12-31"),
        ),
        // Weeks beyond the next one start folded so a long backlog stays calm.
        defaultCollapsed: key.startsWith("week-"),
        accentColor: isOverdue ? "#f4a7b9" : isToday ? "#f9ca76" : "#c4b5e3",
        labelClassName: isOverdue
          ? "text-rose-500"
          : isToday
            ? "text-amber-600"
            : "text-lavender-500",
        countClassName: isOverdue
          ? "bg-rose-100 text-rose-600"
          : isToday
            ? "bg-amber-100 text-amber-700"
            : "bg-lavender-100 text-lavender-500",
      };
    });
}

export function todoCounts(
  todos: Todo[] | null | undefined,
  today: string,
  autoFillPlanned = true,
) {
  const all = todos ?? [];
  const pending = all.filter((t) => !t.completed);
  return {
    total: all.length,
    pending: pending.length,
    completed: all.length - pending.length,
    myDay: selectMyDayEntries(pending, today, autoFillPlanned).length,
    overdue: pending.filter((t) => t.dueDate && t.dueDate < today).length,
    dueToday: pending.filter((t) => t.dueDate === today).length,
  };
}

/**
 * Grouping into the Home panel's buckets: overdue first, then today, soon,
 * no-date. Snoozed items are excluded.
 */
export interface HomeTaskGroup {
  label: string;
  labelColor: string;
  bgFade: string;
  items: Todo[];
}

export function groupHomeTasks(
  todos: Todo[],
  today: string,
): HomeTaskGroup[] {
  const visible = todos.filter((t) => !t.completed && !isSnoozed(t, today));
  const notFocused = visible.filter((t) => !isFocusToday(t, today));

  const overdue = notFocused.filter((t) => t.dueDate && t.dueDate < today);
  const dueToday = notFocused.filter((t) => t.dueDate === today);
  const upcoming = notFocused.filter((t) => t.dueDate && t.dueDate > today);
  const noDate = notFocused.filter((t) => !t.dueDate);

  return [
    { label: "Overdue", labelColor: "text-rose-500", bgFade: "bg-rose-50/20", items: overdue },
    { label: "Due today", labelColor: "text-amber-600", bgFade: "bg-amber-50/20", items: dueToday },
    { label: "Coming up", labelColor: "text-stone-400", bgFade: "", items: upcoming },
    { label: "No date", labelColor: "text-stone-400", bgFade: "", items: noDate },
  ].filter((group) => group.items.length > 0);
}
