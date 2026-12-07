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

const SUBTASK_VALIDATOR = v.optional(v.array(v.object({
  id: v.string(),
  title: v.string(),
  done: v.boolean(),
})));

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

function optionalDate(value: string | null, field: string): string | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!isYmd(trimmed)) throw new Error(`Invalid ${field}`);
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
export interface TodoSubTask {
  id: string;
  title: string;
  done: boolean;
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

  const [occurrences, events, modules] = await Promise.all([
    Promise.all(occurrenceIds.map((id) => ctx.db.get(id!))),
    Promise.all(eventIds.map((id) => ctx.db.get(id!))),
    Promise.all(moduleIds.map((id) => ctx.db.get(id!))),
  ]);

  const occMap = new Map(occurrences.filter(Boolean).map((o) => [o!._id, o]));
  const eventMap = new Map(events.filter(Boolean).map((e) => [e!._id, e]));
  const modMap = new Map(modules.filter(Boolean).map((m) => [m!._id, m]));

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
    manualProgress:
      args.manualProgress === undefined ? undefined : clampProgress(args.manualProgress),
    estimateMinutes: normalizeEstimate(args.estimateMinutes),
    moduleId,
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
  let completionChanged: boolean | null = null;
  if (args.subTasks !== undefined) {
    patch.subTasks = args.subTasks;
    if (args.subTasks.length > 0) {
      const allDone = args.subTasks.every((s) => s.done);
      if (allDone !== todo.completed) {
        patch.completed = allDone;
        patch.completedAt = allDone ? (todo.completedAt ?? Date.now()) : undefined;
        completionChanged = allDone;
      }
    }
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

  if (Object.keys(patch).length > 0) await ctx.db.patch(args.id, patch);
  if (completionChanged !== null) {
    await syncLinkedOccurrence(
      ctx,
      todo.sourceOccurrenceId,
      args.id,
      userId,
      completionChanged,
    );
  }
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
  const nextCompleted =
    args.subTasks.length > 0
      ? args.subTasks.every((s) => s.done)
      : todo.completed;
  await ctx.db.patch(args.id, {
    subTasks: args.subTasks,
    completed: nextCompleted,
    completedAt: nextCompleted ? (todo.completedAt ?? Date.now()) : undefined,
  });
  if (nextCompleted !== todo.completed) {
    await syncLinkedOccurrence(
      ctx,
      todo.sourceOccurrenceId,
      args.id,
      userId,
      nextCompleted,
    );
  }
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
  args: { id: Id<"todos">; focusDate?: string },
) {
  const todo = await ctx.db.get(args.id);
  if (!todo || todo.userId !== userId) throw new Error("Not found");
  const normalized = args.focusDate
    ? optionalDate(args.focusDate, "focus date")
    : undefined;
  await ctx.db.patch(args.id, {
    focusDate: normalized,
    focusOrder: normalized ? Date.now() : undefined,
  });
}

export async function reorderFocusForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  updates: { id: Id<"todos">; focusOrder: number }[],
) {
  for (const { id, focusOrder } of updates) {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId) continue;
    await ctx.db.patch(id, { focusOrder: Math.round(focusOrder) });
  }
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

/** Toggle a single sub-task done/undone; auto-completes parent if all done */
export const updateSubTasks = mutation({
  args: {
    id: v.id("todos"),
    subTasks: v.array(v.object({ id: v.string(), title: v.string(), done: v.boolean() })),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await updateSubTasksForUser(ctx, userId, args);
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

/** Add a todo to "My Day" for a date, or remove it (focusDate undefined). */
export const setFocus = mutation({
  args: { id: v.id("todos"), focusDate: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await setFocusForUser(ctx, userId, args);
  },
});

/** Batch-update focusOrder for drag-to-reorder within "My Day". */
export const reorderFocus = mutation({
  args: {
    updates: v.array(v.object({ id: v.id("todos"), focusOrder: v.number() })),
  },
  handler: async (ctx, { updates }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await reorderFocusForUser(ctx, userId, updates);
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
        subTasks: item.subTasks,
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
