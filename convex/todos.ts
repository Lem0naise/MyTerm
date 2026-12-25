import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { matchModuleByTitle } from "./moduleMatcher";
import { clearOccurrenceForDeletedTodo } from "./lib/cleanup";
import { isYmd } from "./lib/dates";
import { matchesPattern } from "./lib/patterns";

const CATEGORY_VALIDATOR = v.optional(v.union(
  v.literal("lecture_catchup"),
  v.literal("project"),
  v.literal("other"),
));

export const SUBTASK_LINK_VALIDATOR = v.object({
  label: v.optional(v.string()),
  url: v.string(),
});

export const SUBTASK_ITEM_VALIDATOR = v.object({
  id: v.string(),
  title: v.string(),
  done: v.boolean(),
  completedAt: v.optional(v.number()),
  estimateMinutes: v.optional(v.number()),
  plannedDate: v.optional(v.string()),
  plannedStartTime: v.optional(v.string()),
  focusDate: v.optional(v.string()),
  focusOrder: v.optional(v.number()),
  dismissedDate: v.optional(v.string()),
  notes: v.optional(v.string()),
  links: v.optional(v.array(SUBTASK_LINK_VALIDATOR)),
});

const SUBTASK_VALIDATOR = v.optional(v.array(SUBTASK_ITEM_VALIDATOR));

// Clearable variants: null explicitly removes a field. Convex drops undefined
// arguments on the client, so null is the only way to unset a value.
const CLEARABLE_STRING = v.optional(v.union(v.string(), v.null()));
const CLEARABLE_CATEGORY = v.optional(
  v.union(
    v.literal("lecture_catchup"),
    v.literal("project"),
    v.literal("other"),
    v.null(),
  ),
);

/** Estimate is stored as whole minutes; null/0/absent all mean "no estimate". */
function normalizeEstimate(minutes: number | null | undefined): number | undefined {
  if (minutes === undefined || minutes === null) return undefined;
  if (!Number.isFinite(minutes) || minutes <= 0) return undefined;
  return Math.round(minutes);
}

const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function optionalDate(value: string | null, field: string): string | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!isYmd(trimmed)) throw new Error(`Invalid ${field}`);
  return trimmed;
}

function optionalTime(value: string | null, field: string): string | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!TIME_HHMM_RE.test(trimmed)) {
    throw new Error(`Invalid ${field} (expected HH:MM)`);
  }
  return trimmed;
}

function optionalText(value: string | null): string | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

/** Import-time date: an invalid value is dropped rather than failing the batch. */
function importDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return isYmd(value) ? value : undefined;
}

function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

async function assertEventOwned(
  ctx: MutationCtx,
  userId: Id<"users">,
  eventId: Id<"timetableEvents">,
): Promise<void> {
  const event = await ctx.db.get(eventId);
  if (!event || event.userId !== userId) throw new Error("Event not found");
}

async function assertModuleOwned(
  ctx: MutationCtx,
  userId: Id<"users">,
  moduleId: Id<"modules">,
): Promise<void> {
  const module = await ctx.db.get(moduleId);
  if (!module || module.userId !== userId) throw new Error("Module not found");
}

async function assertExamOwned(
  ctx: MutationCtx,
  userId: Id<"users">,
  examId: Id<"exams">,
): Promise<void> {
  const exam = await ctx.db.get(examId);
  if (!exam || exam.userId !== userId) throw new Error("Exam not found");
}

async function assertOccurrenceOwned(
  ctx: MutationCtx,
  userId: Id<"users">,
  occurrenceId: Id<"occurrences">,
): Promise<void> {
  const occurrence = await ctx.db.get(occurrenceId);
  if (!occurrence || occurrence.userId !== userId) {
    throw new Error("Occurrence not found");
  }
}

/**
 * Keep a lecture's occurrence in step with its catch-up todo, so completing the
 * todo marks the lecture done on the timetable (and un-completing reverts it to
 * "todo" while the linked todo still exists).
 */
async function syncLinkedOccurrence(
  ctx: MutationCtx,
  sourceOccurrenceId: Id<"occurrences"> | undefined,
  todoId: Id<"todos">,
  userId: Id<"users">,
  completed: boolean,
) {
  if (!sourceOccurrenceId) return;
  const occ = await ctx.db.get(sourceOccurrenceId);
  if (!occ || occ.userId !== userId) return;
  if (occ.todoId && occ.todoId !== todoId) return;
  await ctx.db.patch(sourceOccurrenceId, {
    status: completed ? "done" : "todo",
    completedAt: completed ? Date.now() : undefined,
  });
}

// Keep this order in sync with CATEGORY_ORDER in src/lib/tasks.ts.
const CATEGORY_ORDER = { project: 0, other: 1, lecture_catchup: 2 } as const;

export type TodoCategory = "lecture_catchup" | "project" | "other";

export interface TodoSubTaskLink {
  label?: string;
  url: string;
}

export interface TodoSubTask {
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
  links?: TodoSubTaskLink[];
}

function sanitizeLinks(
  links: TodoSubTaskLink[] | undefined,
): TodoSubTaskLink[] | undefined {
  if (!links) return undefined;
  const cleaned: TodoSubTaskLink[] = [];
  for (const link of links) {
    const url = link.url.trim();
    if (!url) continue;
    const label = link.label?.trim();
    cleaned.push(label ? { label, url } : { url });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeSubTasks(
  subTasks: TodoSubTask[],
  options?: { previous?: TodoSubTask[]; lenientDates?: boolean },
): TodoSubTask[] {
  const prevById = new Map((options?.previous ?? []).map((s) => [s.id, s]));
  const lenient = options?.lenientDates ?? false;

  return subTasks.map((st) => {
    const id = st.id.trim();
    const title = st.title.trim();
    if (!id) throw new Error("Sub-task id is required");
    if (!title) throw new Error("Sub-task title is required");

    const prev = prevById.get(id);
    const done = Boolean(st.done);
    const completedAt = done
      ? (st.completedAt ?? prev?.completedAt ?? Date.now())
      : undefined;

    const cleanDate = (val: string | undefined, field: string) => {
      if (!val) return undefined;
      const trimmed = val.trim();
      if (!trimmed) return undefined;
      if (isYmd(trimmed)) return trimmed;
      if (lenient) return undefined;
      throw new Error(`Invalid sub-task ${field} (expected YYYY-MM-DD)`);
    };

    const cleanTime = (val: string | undefined, field: string) => {
      if (!val) return undefined;
      const trimmed = val.trim();
      if (!trimmed) return undefined;
      if (TIME_HHMM_RE.test(trimmed)) return trimmed;
      if (lenient) return undefined;
      throw new Error(`Invalid sub-task ${field} (expected HH:MM)`);
    };

    const out: TodoSubTask = { id, title, done };
    if (completedAt !== undefined) out.completedAt = completedAt;

    const est = normalizeEstimate(st.estimateMinutes);
    if (est !== undefined) out.estimateMinutes = est;

    const plannedDate = cleanDate(st.plannedDate, "plannedDate");
    if (plannedDate) out.plannedDate = plannedDate;

    const plannedStartTime = cleanTime(st.plannedStartTime, "plannedStartTime");
    if (plannedStartTime) out.plannedStartTime = plannedStartTime;

    const focusDate = cleanDate(st.focusDate, "focusDate");
    if (focusDate) out.focusDate = focusDate;

    if (focusDate && typeof st.focusOrder === "number" && Number.isFinite(st.focusOrder)) {
      out.focusOrder = Math.round(st.focusOrder);
    }

    const dismissedDate = cleanDate(st.dismissedDate, "dismissedDate");
    if (dismissedDate) out.dismissedDate = dismissedDate;

    const notes = st.notes?.trim();
    if (notes) out.notes = notes;

    const links = sanitizeLinks(st.links);
    if (links) out.links = links;

    return out;
  });
}

export async function listTodosForUser(
  ctx: QueryCtx,
  userId: Id<"users">,
  includeCompleted?: boolean,
) {
  const todos = includeCompleted
    ? await ctx.db
        .query("todos")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect()
    : await ctx.db
        .query("todos")
        .withIndex("by_user_completed", (q) =>
          q.eq("userId", userId).eq("completed", false),
        )
        .collect();

  const sorted = todos.sort((a, b) => {
    const catA = a.category ?? "other";
    const catB = b.category ?? "other";
    if (catA !== catB) return CATEGORY_ORDER[catA] - CATEGORY_ORDER[catB];
    if (a.manualOrder !== undefined && b.manualOrder !== undefined) {
      return a.manualOrder - b.manualOrder;
    }
    if (a.manualOrder !== undefined) return -1;
    if (b.manualOrder !== undefined) return 1;
    if (a.highPriority !== b.highPriority) return a.highPriority ? -1 : 1;
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    return a.createdAt - b.createdAt;
  });

  const occurrenceIds = [...new Set(sorted.map((t) => t.sourceOccurrenceId).filter(Boolean))];
  const eventIds = [...new Set(sorted.map((t) => t.linkedEventId).filter(Boolean))];
  const moduleIds = [...new Set(sorted.map((t) => t.moduleId).filter(Boolean))];
  const examIds = [...new Set(sorted.map((t) => t.examId).filter(Boolean))];

  const [occurrences, events, modules, exams] = await Promise.all([
    Promise.all(occurrenceIds.map((id) => ctx.db.get(id!))),
    Promise.all(eventIds.map((id) => ctx.db.get(id!))),
    Promise.all(moduleIds.map((id) => ctx.db.get(id!))),
    Promise.all(examIds.map((id) => ctx.db.get(id!))),
  ]);

  const occMap = new Map(occurrences.filter(Boolean).map((o) => [o!._id, o]));
  const eventMap = new Map(events.filter(Boolean).map((e) => [e!._id, e]));
  const modMap = new Map(modules.filter(Boolean).map((m) => [m!._id, m]));
  const examMap = new Map(exams.filter(Boolean).map((ex) => [ex!._id, ex]));

  return sorted.map((todo) => ({
    ...todo,
    sourceOccurrenceDate: todo.sourceOccurrenceId
      ? (occMap.get(todo.sourceOccurrenceId)?.date as string | undefined)
      : undefined,
    linkedEventTitle: todo.linkedEventId
      ? (eventMap.get(todo.linkedEventId)?.title as string | undefined)
      : undefined,
    moduleName: todo.moduleId
      ? (modMap.get(todo.moduleId)?.name as string | undefined)
      : undefined,
    examTitle: todo.examId
      ? (examMap.get(todo.examId)?.title as string | undefined)
      : undefined,
    examDate: todo.examId
      ? (examMap.get(todo.examId)?.date as string | undefined)
      : undefined,
  }));
}

export async function createTodoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    title: string;
    description?: string;
    dueDate?: string;
    highPriority: boolean;
    sourceOccurrenceId?: Id<"occurrences">;
    category?: TodoCategory;
    subTasks?: TodoSubTask[];
    manualProgress?: number;
    estimateMinutes?: number;
    linkedEventId?: Id<"timetableEvents">;
    moduleId?: Id<"modules">;
    examId?: Id<"exams">;
    focusDate?: string;
    focusOrder?: number;
    snoozedUntil?: string;
  },
) {
  const title = args.title.trim();
  if (!title) throw new Error("Title is required");
  if (args.linkedEventId) await assertEventOwned(ctx, userId, args.linkedEventId);
  if (args.sourceOccurrenceId) {
    await assertOccurrenceOwned(ctx, userId, args.sourceOccurrenceId);
  }
  if (args.moduleId) await assertModuleOwned(ctx, userId, args.moduleId);
  if (args.examId) await assertExamOwned(ctx, userId, args.examId);

  const dueDate = args.dueDate ? optionalDate(args.dueDate, "due date") : undefined;
  const focusDate = args.focusDate ? optionalDate(args.focusDate, "focus date") : undefined;
  const snoozedUntil = args.snoozedUntil
    ? optionalDate(args.snoozedUntil, "snooze date")
    : undefined;

  const moduleId =
    args.moduleId ?? (await matchModuleByTitle(ctx, userId, title));

  return await ctx.db.insert("todos", {
    ...args,
    title,
    description: args.description?.trim() || undefined,
    dueDate,
    focusDate,
    snoozedUntil,
    subTasks: args.subTasks ? sanitizeSubTasks(args.subTasks) : undefined,
    manualProgress:
      args.manualProgress === undefined ? undefined : clampProgress(args.manualProgress),
    estimateMinutes: normalizeEstimate(args.estimateMinutes),
    moduleId,
    examId: args.examId,
    userId,
    completed: false,
    createdAt: Date.now(),
  });
}

export async function updateTodoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    id: Id<"todos">;
    title?: string;
    description?: string | null;
    dueDate?: string | null;
    highPriority?: boolean;
    category?: TodoCategory | null;
    subTasks?: TodoSubTask[];
    manualProgress?: number;
    estimateMinutes?: number | null;
    linkedEventId?: Id<"timetableEvents"> | null;
    moduleId?: Id<"modules"> | null;
    examId?: Id<"exams"> | null;
    focusDate?: string | null;
    focusOrder?: number;
    snoozedUntil?: string | null;
  },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");

  const patch: Record<string, unknown> = {};

  if (args.title !== undefined) {
    const title = args.title.trim();
    if (!title) throw new Error("Title is required");
    patch.title = title;
  }
  if (args.description !== undefined) patch.description = optionalText(args.description);
  if (args.dueDate !== undefined) patch.dueDate = optionalDate(args.dueDate, "due date");
  if (args.highPriority !== undefined) patch.highPriority = args.highPriority;
  if (args.category !== undefined) patch.category = args.category ?? undefined;
  if (args.subTasks !== undefined) {
    patch.subTasks = sanitizeSubTasks(args.subTasks, { previous: todo.subTasks });
  }
  if (args.manualProgress !== undefined) {
    patch.manualProgress = clampProgress(args.manualProgress);
  }
  if (args.estimateMinutes !== undefined) {
    patch.estimateMinutes = normalizeEstimate(args.estimateMinutes);
  }
  if (args.focusDate !== undefined) {
    patch.focusDate = optionalDate(args.focusDate, "focus date");
    if (args.focusDate === null) patch.focusOrder = undefined;
  }
  if (args.focusOrder !== undefined && Number.isFinite(args.focusOrder)) {
    patch.focusOrder = Math.round(args.focusOrder);
  }
  if (args.snoozedUntil !== undefined) {
    patch.snoozedUntil = optionalDate(args.snoozedUntil, "snooze date");
    if (args.snoozedUntil) {
      patch.focusDate = undefined;
      patch.focusOrder = undefined;
    }
  }
  if (args.linkedEventId !== undefined) {
    if (args.linkedEventId) {
      await assertEventOwned(ctx, userId, args.linkedEventId);
      patch.linkedEventId = args.linkedEventId;
    } else {
      patch.linkedEventId = undefined;
    }
  }
  if (args.moduleId !== undefined) {
    if (args.moduleId) {
      await assertModuleOwned(ctx, userId, args.moduleId);
      patch.moduleId = args.moduleId;
    } else {
      patch.moduleId = undefined;
    }
  } else if (args.title !== undefined && !todo.moduleId) {
    const matched = await matchModuleByTitle(ctx, userId, args.title.trim());
    if (matched) patch.moduleId = matched;
  }
  if (args.examId !== undefined) {
    if (args.examId) {
      await assertExamOwned(ctx, userId, args.examId);
      patch.examId = args.examId;
    } else {
      patch.examId = undefined;
    }
  }

  if (Object.keys(patch).length > 0) await ctx.db.patch(args.id, patch);
}

export async function completeTodoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { id: Id<"todos">; completed: boolean },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  await ctx.db.patch(args.id, {
    completed: args.completed,
    completedAt: args.completed ? Date.now() : undefined,
  });
  await syncLinkedOccurrence(ctx, todo.sourceOccurrenceId, args.id, userId, args.completed);
}

export async function removeTodoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: Id<"todos">,
) {
  const todo = await ctx.db.get(id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  await clearOccurrenceForDeletedTodo(ctx, todo);
  await ctx.db.delete(id);
}

export async function updateSubTasksForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { id: Id<"todos">; subTasks: TodoSubTask[] },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  const sanitized = sanitizeSubTasks(args.subTasks, { previous: todo.subTasks });
  await ctx.db.patch(args.id, { subTasks: sanitized });
}

export async function patchSubTaskForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    id: Id<"todos">;
    subTaskId: string;
    title?: string;
    done?: boolean;
    estimateMinutes?: number | null;
    plannedDate?: string | null;
    plannedStartTime?: string | null;
    focusDate?: string | null;
    dismissedDate?: string | null;
    notes?: string | null;
    links?: TodoSubTaskLink[] | null;
  },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  const current = todo.subTasks ?? [];
  const idx = current.findIndex((s) => s.id === args.subTaskId);
  if (idx === -1) throw new Error("Sub-task not found");

  const existing = current[idx];
  const updated: TodoSubTask = { ...existing };

  if (args.title !== undefined) {
    const title = args.title.trim();
    if (!title) throw new Error("Sub-task title is required");
    updated.title = title;
  }
  if (args.done !== undefined) {
    updated.done = args.done;
    updated.completedAt = args.done
      ? (existing.completedAt ?? Date.now())
      : undefined;
  }
  if (args.estimateMinutes !== undefined) {
    updated.estimateMinutes = normalizeEstimate(args.estimateMinutes);
  }
  if (args.plannedDate !== undefined) {
    const planned = optionalDate(args.plannedDate, "planned date");
    updated.plannedDate = planned;
    if (!planned && args.plannedStartTime === undefined) {
      updated.plannedStartTime = undefined;
    }
    if (planned && updated.dismissedDate === planned) {
      updated.dismissedDate = undefined;
    }
  }
  if (args.plannedStartTime !== undefined) {
    updated.plannedStartTime = optionalTime(
      args.plannedStartTime,
      "planned start time",
    );
  }
  if (args.focusDate !== undefined) {
    const focus = optionalDate(args.focusDate, "focus date");
    updated.focusDate = focus;
    if (focus) {
      if (!existing.focusOrder) updated.focusOrder = Date.now();
      if (updated.dismissedDate === focus) updated.dismissedDate = undefined;
    } else {
      updated.focusOrder = undefined;
    }
  }
  if (args.dismissedDate !== undefined) {
    updated.dismissedDate = optionalDate(args.dismissedDate, "dismissed date");
  }
  if (args.notes !== undefined) {
    updated.notes = optionalText(args.notes);
  }
  if (args.links !== undefined) {
    updated.links = args.links === null ? undefined : sanitizeLinks(args.links);
  }

  const next = current.map((s, i) => (i === idx ? updated : s));
  const sanitized = sanitizeSubTasks(next, { previous: current });
  await ctx.db.patch(args.id, { subTasks: sanitized });
  return sanitized[idx];
}

export async function updateProgressForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { id: Id<"todos">; manualProgress: number },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  await ctx.db.patch(args.id, { manualProgress: clampProgress(args.manualProgress) });
}

export async function setEstimateForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { id: Id<"todos">; minutes: number | null },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  if (args.minutes !== null && !Number.isFinite(args.minutes)) {
    throw new Error("Invalid estimate");
  }
  await ctx.db.patch(args.id, { estimateMinutes: normalizeEstimate(args.minutes) });
}

export async function reorderTodosForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  updates: { id: Id<"todos">; manualOrder: number }[],
) {
  for (const { id, manualOrder } of updates) {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId) continue;
    await ctx.db.patch(id, { manualOrder: Math.round(manualOrder) });
  }
}

export async function setFocusForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    id: Id<"todos">;
    subTaskId?: string;
    focusDate?: string;
    dismissDate?: string;
  },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  const normalized = args.focusDate
    ? optionalDate(args.focusDate, "focus date")
    : undefined;
  const normalizedDismiss = args.dismissDate
    ? optionalDate(args.dismissDate, "dismiss date")
    : undefined;

  if (args.subTaskId) {
    const current = todo.subTasks ?? [];
    const idx = current.findIndex((s) => s.id === args.subTaskId);
    if (idx === -1) throw new Error("Sub-task not found");

    const next = current.map((s) => {
      if (s.id !== args.subTaskId) return s;
      const updated: TodoSubTask = { ...s };
      if (normalized) {
        updated.focusDate = normalized;
        updated.focusOrder = Date.now();
        if (updated.dismissedDate === normalized) {
          updated.dismissedDate = undefined;
        }
      } else {
        updated.focusDate = undefined;
        updated.focusOrder = undefined;
        if (normalizedDismiss && (args.dismissDate || s.plannedDate === normalizedDismiss)) {
          updated.dismissedDate = normalizedDismiss;
        }
      }
      return updated;
    });
    await ctx.db.patch(args.id, { subTasks: next });
    return;
  }

  await ctx.db.patch(args.id, {
    focusDate: normalized,
    focusOrder: normalized ? Date.now() : undefined,
  });
}

export async function reorderFocusForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  updates: { id: Id<"todos">; subTaskId?: string; focusOrder: number }[],
) {
  const subUpdatesByTodo = new Map<Id<"todos">, Map<string, number>>();
  const taskUpdates: Array<{ id: Id<"todos">; focusOrder: number }> = [];

  for (const u of updates) {
    if (u.subTaskId) {
      const map = subUpdatesByTodo.get(u.id) ?? new Map<string, number>();
      map.set(u.subTaskId, Math.round(u.focusOrder));
      subUpdatesByTodo.set(u.id, map);
    } else {
      taskUpdates.push({ id: u.id, focusOrder: Math.round(u.focusOrder) });
    }
  }

  for (const { id, focusOrder } of taskUpdates) {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId) continue;
    await ctx.db.patch(id, { focusOrder });
  }

  for (const [id, orderBySubId] of subUpdatesByTodo) {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId || !todo.subTasks) continue;
    const next = todo.subTasks.map((s) => {
      const order = orderBySubId.get(s.id);
      return order !== undefined ? { ...s, focusOrder: order } : s;
    });
    await ctx.db.patch(id, { subTasks: next });
  }
}

export async function carryOverFocusForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    action: "move_to_today" | "dismiss";
    today: string;
    items: { id: Id<"todos">; subTaskId?: string }[];
  },
) {
  if (!isYmd(args.today)) throw new Error("Invalid today date (expected YYYY-MM-DD)");
  const baseOrder = Date.now();
  const subItemsByTodo = new Map<Id<"todos">, Array<{ subTaskId: string; order: number }>>();
  const taskItems: Array<{ id: Id<"todos">; order: number }> = [];

  for (let i = 0; i < args.items.length; i++) {
    const item = args.items[i];
    if (item.subTaskId) {
      const list = subItemsByTodo.get(item.id) ?? [];
      list.push({ subTaskId: item.subTaskId, order: baseOrder + i });
      subItemsByTodo.set(item.id, list);
    } else {
      taskItems.push({ id: item.id, order: baseOrder + i });
    }
  }

  let updated = 0;
  for (const { id, order } of taskItems) {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId) continue;
    if (args.action === "move_to_today") {
      await ctx.db.patch(id, { focusDate: args.today, focusOrder: order });
    } else {
      await ctx.db.patch(id, { focusDate: undefined, focusOrder: undefined });
    }
    updated++;
  }

  for (const [id, entries] of subItemsByTodo) {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId || !todo.subTasks) continue;
    const orderBySub = new Map(entries.map((e) => [e.subTaskId, e.order]));
    let changed = false;
    const next = todo.subTasks.map((s) => {
      const order = orderBySub.get(s.id);
      if (order === undefined) return s;
      changed = true;
      if (args.action === "move_to_today") {
        return {
          ...s,
          focusDate: args.today,
          focusOrder: order,
          dismissedDate: s.dismissedDate === args.today ? undefined : s.dismissedDate,
        };
      }
      return {
        ...s,
        focusDate: undefined,
        focusOrder: undefined,
      };
    });
    if (changed) {
      await ctx.db.patch(id, { subTasks: next });
      updated += entries.length;
    }
  }

  return { updated };
}

export async function applyRescheduleForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  moves: {
    id: Id<"todos">;
    subTaskId: string;
    plannedDate: string;
    plannedStartTime?: string | null;
  }[],
) {
  const byTodo = new Map<
    Id<"todos">,
    Map<string, { plannedDate: string; plannedStartTime?: string | null }>
  >();
  for (const move of moves) {
    if (!isYmd(move.plannedDate)) {
      throw new Error(`Invalid plannedDate: ${move.plannedDate}`);
    }
    const normalizedTime =
      move.plannedStartTime !== undefined
        ? (optionalTime(move.plannedStartTime, "planned start time") ?? null)
        : undefined;
    const map =
      byTodo.get(move.id) ??
      new Map<string, { plannedDate: string; plannedStartTime?: string | null }>();
    map.set(move.subTaskId, {
      plannedDate: move.plannedDate,
      plannedStartTime: normalizedTime,
    });
    byTodo.set(move.id, map);
  }

  let applied = 0;
  for (const [id, moveBySubId] of byTodo) {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId || !todo.subTasks) continue;
    let changed = false;
    const next = todo.subTasks.map((s) => {
      const move = moveBySubId.get(s.id);
      if (!move) return s;
      changed = true;
      applied++;
      const updated: TodoSubTask = {
        ...s,
        plannedDate: move.plannedDate,
        dismissedDate:
          s.dismissedDate === move.plannedDate ? undefined : s.dismissedDate,
      };
      if (move.plannedStartTime !== undefined) {
        updated.plannedStartTime = move.plannedStartTime ?? undefined;
      }
      return updated;
    });
    if (changed) await ctx.db.patch(id, { subTasks: next });
  }

  return { applied };
}

export async function snoozeTodoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { id: Id<"todos">; until?: string },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  const snoozedUntil = args.until ? optionalDate(args.until, "snooze date") : undefined;
  await ctx.db.patch(args.id, {
    snoozedUntil,
    ...(snoozedUntil ? { focusDate: undefined, focusOrder: undefined } : {}),
  });
}

export async function bulkUpdateTodosForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  updates: {
    id: Id<"todos">;
    dueDate?: string | null;
    highPriority?: boolean;
    category?: TodoCategory | null;
    snoozedUntil?: string | null;
    focusDate?: string | null;
  }[],
) {
  for (const u of updates) {
    const todo = await ctx.db.get(u.id);
    if (!todo || todo.userId !== userId) continue;
    const patch: Record<string, unknown> = {};
    if (u.dueDate !== undefined) patch.dueDate = optionalDate(u.dueDate, "due date");
    if (u.highPriority !== undefined) patch.highPriority = u.highPriority;
    if (u.category !== undefined) patch.category = u.category ?? undefined;
    if (u.snoozedUntil !== undefined) {
      patch.snoozedUntil = optionalDate(u.snoozedUntil, "snooze date");
    }
    if (u.focusDate !== undefined) {
      patch.focusDate = optionalDate(u.focusDate, "focus date");
      if (u.focusDate === null) patch.focusOrder = undefined;
    }
    if (Object.keys(patch).length > 0) await ctx.db.patch(u.id, patch);
  }
}

export async function bulkRemoveTodosForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  ids: Id<"todos">[],
) {
  for (const id of ids) {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId) continue;
    await clearOccurrenceForDeletedTodo(ctx, todo);
    await ctx.db.delete(id);
  }
}

export const list = query({
  args: { includeCompleted: v.optional(v.boolean()) },
  handler: async (ctx, { includeCompleted }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await listTodosForUser(ctx, userId, includeCompleted);
  },
});

export const create = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    highPriority: v.boolean(),
    sourceOccurrenceId: v.optional(v.id("occurrences")),
    category: CATEGORY_VALIDATOR,
    subTasks: SUBTASK_VALIDATOR,
    manualProgress: v.optional(v.number()),
    estimateMinutes: v.optional(v.number()),
    linkedEventId: v.optional(v.id("timetableEvents")),
    moduleId: v.optional(v.id("modules")),
    examId: v.optional(v.id("exams")),
    focusDate: v.optional(v.string()),
    focusOrder: v.optional(v.number()),
    snoozedUntil: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await createTodoForUser(ctx, userId, args);
  },
});

export const update = mutation({
  args: {
    id: v.id("todos"),
    title: v.optional(v.string()),
    description: CLEARABLE_STRING,
    dueDate: CLEARABLE_STRING,
    highPriority: v.optional(v.boolean()),
    category: CLEARABLE_CATEGORY,
    subTasks: SUBTASK_VALIDATOR,
    manualProgress: v.optional(v.number()),
    estimateMinutes: v.optional(v.union(v.number(), v.null())),
    linkedEventId: v.optional(v.union(v.id("timetableEvents"), v.null())),
    moduleId: v.optional(v.union(v.id("modules"), v.null())),
    examId: v.optional(v.union(v.id("exams"), v.null())),
    focusDate: CLEARABLE_STRING,
    focusOrder: v.optional(v.number()),
    snoozedUntil: CLEARABLE_STRING,
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await updateTodoForUser(ctx, userId, args);
  },
});

export const complete = mutation({
  args: { id: v.id("todos"), completed: v.boolean() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await completeTodoForUser(ctx, userId, args);
  },
});

export const remove = mutation({
  args: { id: v.id("todos") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await removeTodoForUser(ctx, userId, id);
  },
});

/** Replace a todo's sub-task list (does not auto-complete the parent task). */
export const updateSubTasks = mutation({
  args: {
    id: v.id("todos"),
    subTasks: v.array(SUBTASK_ITEM_VALIDATOR),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await updateSubTasksForUser(ctx, userId, args);
  },
});

/** Atomically patch one sub-task without replacing the whole array. */
export const patchSubTask = mutation({
  args: {
    id: v.id("todos"),
    subTaskId: v.string(),
    title: v.optional(v.string()),
    done: v.optional(v.boolean()),
    estimateMinutes: v.optional(v.union(v.number(), v.null())),
    plannedDate: CLEARABLE_STRING,
    plannedStartTime: CLEARABLE_STRING,
    focusDate: CLEARABLE_STRING,
    dismissedDate: CLEARABLE_STRING,
    notes: CLEARABLE_STRING,
    links: v.optional(v.union(v.array(SUBTASK_LINK_VALIDATOR), v.null())),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await patchSubTaskForUser(ctx, userId, args);
  },
});

/** Update the manual progress value (0-100) on a project todo */
export const updateProgress = mutation({
  args: { id: v.id("todos"), manualProgress: v.number() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await updateProgressForUser(ctx, userId, args);
  },
});

/** Set (or clear with null) a task's effort estimate in minutes. */
export const setEstimate = mutation({
  args: {
    id: v.id("todos"),
    minutes: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await setEstimateForUser(ctx, userId, args);
  },
});

/** Batch-update manualOrder for drag-to-reorder */
export const reorder = mutation({
  args: {
    updates: v.array(v.object({ id: v.id("todos"), manualOrder: v.number() })),
  },
  handler: async (ctx, { updates }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await reorderTodosForUser(ctx, userId, updates);
  },
});

/** Add a todo or sub-task to "My Day" for a date, or remove it (focusDate undefined). */
export const setFocus = mutation({
  args: {
    id: v.id("todos"),
    subTaskId: v.optional(v.string()),
    focusDate: v.optional(v.string()),
    dismissDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await setFocusForUser(ctx, userId, args);
  },
});

/** Batch-update focusOrder for drag-to-reorder within "My Day". */
export const reorderFocus = mutation({
  args: {
    updates: v.array(
      v.object({
        id: v.id("todos"),
        subTaskId: v.optional(v.string()),
        focusOrder: v.number(),
      }),
    ),
  },
  handler: async (ctx, { updates }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await reorderFocusForUser(ctx, userId, updates);
  },
});

/** Move or dismiss unfinished My Day items carried over from past dates. */
export const carryOverFocus = mutation({
  args: {
    action: v.union(v.literal("move_to_today"), v.literal("dismiss")),
    today: v.string(),
    items: v.array(
      v.object({
        id: v.id("todos"),
        subTaskId: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await carryOverFocusForUser(ctx, userId, args);
  },
});

/** Apply plannedDate updates across one or more projects' sub-tasks. */
export const applyReschedule = mutation({
  args: {
    moves: v.array(
      v.object({
        id: v.id("todos"),
        subTaskId: v.string(),
        plannedDate: v.string(),
        plannedStartTime: CLEARABLE_STRING,
      }),
    ),
  },
  handler: async (ctx, { moves }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await applyRescheduleForUser(ctx, userId, moves);
  },
});

/** Snooze a todo until a date, or clear the snooze (until undefined). */
export const snooze = mutation({
  args: { id: v.id("todos"), until: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await snoozeTodoForUser(ctx, userId, args);
  },
});

/** Apply the same edits to many todos (bulk triage). null clears a field. */
export const bulkUpdate = mutation({
  args: {
    updates: v.array(
      v.object({
        id: v.id("todos"),
        dueDate: CLEARABLE_STRING,
        highPriority: v.optional(v.boolean()),
        category: CLEARABLE_CATEGORY,
        snoozedUntil: CLEARABLE_STRING,
        focusDate: CLEARABLE_STRING,
      }),
    ),
  },
  handler: async (ctx, { updates }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await bulkUpdateTodosForUser(ctx, userId, updates);
  },
});

/** Delete many todos at once. */
export const bulkRemove = mutation({
  args: { ids: v.array(v.id("todos")) },
  handler: async (ctx, { ids }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await bulkRemoveTodosForUser(ctx, userId, ids);
  },
});

/**
 * Bulk create tasks from a browser-side guest backup. Used once when a guest
 * signs in; the whole batch is atomic.
 */
export const importMany = mutation({
  args: {
    items: v.array(
      v.object({
        title: v.string(),
        description: v.optional(v.string()),
        dueDate: v.optional(v.string()),
        highPriority: v.optional(v.boolean()),
        category: CATEGORY_VALIDATOR,
        subTasks: SUBTASK_VALIDATOR,
        manualProgress: v.optional(v.number()),
        estimateMinutes: v.optional(v.number()),
        focusDate: v.optional(v.string()),
        focusOrder: v.optional(v.number()),
        manualOrder: v.optional(v.number()),
        snoozedUntil: v.optional(v.string()),
        completed: v.optional(v.boolean()),
        completedAt: v.optional(v.number()),
        createdAt: v.optional(v.number()),
      }),
    ),
  },
  handler: async (ctx, { items }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    if (items.length > 500) throw new Error("Too many tasks to import");

    // Idempotent: a guest import that fails halfway can be retried (or repeated
    // by another tab) without duplicating tasks. Guest tasks always carry a
    // stable createdAt, which pairs with the title as the natural identity.
    const existing = await ctx.db
      .query("todos")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const keyOf = (title: string, createdAt: number) =>
      `${title}\u0000${createdAt}`;
    const byKey = new Map<string, Id<"todos">>();
    for (const todo of existing) {
      byKey.set(keyOf(todo.title, todo.createdAt), todo._id);
    }

    const modules = await ctx.db
      .query("modules")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const matchModule = (title: string): Id<"modules"> | undefined =>
      modules.find((mod) =>
        mod.patterns.some((pattern) => matchesPattern(pattern, title)),
      )?._id;

    const ids: (Id<"todos"> | null)[] = [];
    let imported = 0;
    for (const item of items) {
      const title = item.title.trim();
      if (!title) {
        ids.push(null);
        continue;
      }
      const createdAt = item.createdAt ?? Date.now();
      const key = keyOf(title, createdAt);
      const duplicate = byKey.get(key);
      if (duplicate) {
        ids.push(duplicate);
        continue;
      }
      const completed = item.completed ?? false;
      const id = await ctx.db.insert("todos", {
        userId,
        title,
        description: item.description?.trim() || undefined,
        dueDate: importDate(item.dueDate),
        highPriority: item.highPriority ?? false,
        completed,
        completedAt: completed
          ? (item.completedAt ?? Date.now())
          : undefined,
        createdAt,
        category: item.category ?? "other",
        subTasks: item.subTasks
          ? sanitizeSubTasks(item.subTasks, { lenientDates: true })
          : undefined,
        manualProgress:
          item.manualProgress === undefined
            ? undefined
            : clampProgress(item.manualProgress),
        estimateMinutes: normalizeEstimate(item.estimateMinutes),
        focusDate: importDate(item.focusDate),
        focusOrder: item.focusOrder,
        manualOrder: item.manualOrder,
        snoozedUntil: importDate(item.snoozedUntil),
        moduleId: matchModule(title),
      });
      byKey.set(key, id);
      ids.push(id);
      imported++;
    }
    return { imported, ids };
  },
});
