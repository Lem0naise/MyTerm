import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Id } from "./_generated/dataModel";
import { isYmd } from "./lib/dates";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

function normalizeMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 1;
  return Math.min(1440, Math.max(1, Math.round(minutes)));
}

function normalizeTime(time: string): string {
  const trimmed = time.trim();
  if (!TIME_RE.test(trimmed)) throw new Error("Invalid time");
  return trimmed.slice(0, 5);
}

/** Import-time time: an invalid value drops that session instead of the batch. */
function tryNormalizeTime(time: string): string | undefined {
  const trimmed = time.trim();
  return TIME_RE.test(trimmed) ? trimmed.slice(0, 5) : undefined;
}

export async function listPomoForUser(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db
    .query("pomoSessions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .order("desc")
    .collect();
}

export async function addPomoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    date: string;
    time: string;
    minutes: number;
    topic: string;
    taskId?: Id<"todos">;
    taskName?: string;
    subTaskId?: string;
    subTaskName?: string;
    notes?: string;
  },
) {
  if (!isYmd(args.date)) throw new Error("Invalid date");

  // A task may have been deleted while the timer ran; keep the session and
  // drop the dangling link instead of failing the save.
  let taskId: Id<"todos"> | undefined = args.taskId;
  let taskName = args.taskName?.trim() || undefined;
  let subTaskId = args.subTaskId?.trim() || undefined;
  let subTaskName = args.subTaskName?.trim() || undefined;
  const notes = args.notes?.trim() || undefined;

  if (taskId) {
    const todo = await ctx.db.get(taskId);
    if (!todo || todo.userId !== userId) {
      taskId = undefined;
      taskName = undefined;
      subTaskId = undefined;
    } else {
      if (!taskName) taskName = todo.title;
      if (subTaskId) {
        const subTask = (todo.subTasks ?? []).find((s) => s.id === subTaskId);
        if (subTask) {
          if (!subTaskName) subTaskName = subTask.title;
        } else {
          subTaskId = undefined;
        }
      }
    }
  } else {
    subTaskId = undefined;
  }

  return await ctx.db.insert("pomoSessions", {
    userId,
    date: args.date,
    time: normalizeTime(args.time),
    minutes: normalizeMinutes(args.minutes),
    topic: args.topic.trim() || "Work",
    taskId,
    taskName,
    subTaskId,
    subTaskName,
    notes,
    createdAt: Date.now(),
  });
}

export async function updatePomoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    id: Id<"pomoSessions">;
    notes?: string | null;
    topic?: string;
    taskId?: Id<"todos"> | null;
    taskName?: string | null;
    subTaskId?: string | null;
    subTaskName?: string | null;
  },
) {
  const session = await ctx.db.get(args.id);
  if (!session || session.userId !== userId) throw new Error("Not found");

  const patch: Record<string, unknown> = {};

  if (args.notes !== undefined) {
    patch.notes = args.notes === null ? undefined : (args.notes.trim() || undefined);
  }
  if (args.topic !== undefined) {
    patch.topic = args.topic.trim() || "Work";
  }

  let effectiveTaskId: Id<"todos"> | undefined = session.taskId;
  if (args.taskId !== undefined) {
    if (args.taskId === null) {
      patch.taskId = undefined;
      patch.taskName = args.taskName === undefined || args.taskName === null
        ? undefined
        : (args.taskName.trim() || undefined);
      patch.subTaskId = undefined;
      patch.subTaskName = undefined;
      effectiveTaskId = undefined;
    } else {
      const todo = await ctx.db.get(args.taskId);
      if (!todo || todo.userId !== userId) throw new Error("Task not found");
      patch.taskId = args.taskId;
      effectiveTaskId = args.taskId;
      patch.taskName =
        args.taskName === null
          ? undefined
          : (args.taskName?.trim() || todo.title);
      if (args.subTaskId === undefined && args.taskId !== session.taskId) {
        patch.subTaskId = undefined;
        patch.subTaskName = undefined;
      }
    }
  } else if (args.taskName !== undefined) {
    patch.taskName = args.taskName === null ? undefined : (args.taskName.trim() || undefined);
  }

  if (args.subTaskId !== undefined && args.taskId !== null) {
    if (args.subTaskId === null) {
      patch.subTaskId = undefined;
      patch.subTaskName = undefined;
    } else {
      const trimmed = args.subTaskId.trim();
      if (!trimmed) {
        patch.subTaskId = undefined;
        patch.subTaskName = undefined;
      } else if (!effectiveTaskId) {
        patch.subTaskId = undefined;
        patch.subTaskName =
          args.subTaskName === null ? undefined : (args.subTaskName?.trim() || undefined);
      } else {
        const todo = await ctx.db.get(effectiveTaskId);
        const subTask = todo && todo.userId === userId
          ? (todo.subTasks ?? []).find((s) => s.id === trimmed)
          : undefined;
        if (!subTask) throw new Error("Sub-task not found on linked task");
        patch.subTaskId = subTask.id;
        patch.subTaskName =
          args.subTaskName === null
            ? undefined
            : (args.subTaskName?.trim() || subTask.title);
      }
    }
  } else if (args.subTaskName !== undefined && args.taskId !== null) {
    patch.subTaskName =
      args.subTaskName === null ? undefined : (args.subTaskName.trim() || undefined);
  }

  if (Object.keys(patch).length > 0) await ctx.db.patch(args.id, patch);
}

export async function removePomoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: Id<"pomoSessions">,
) {
  const session = await ctx.db.get(id);
  if (!session || session.userId !== userId) throw new Error("Not found");
  await ctx.db.delete(id);
}

export async function clearAllPomoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
) {
  const sessions = await ctx.db
    .query("pomoSessions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const s of sessions) {
    await ctx.db.delete(s._id);
  }
  return sessions.length;
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await listPomoForUser(ctx, userId);
  },
});

export const add = mutation({
  args: {
    date: v.string(),
    time: v.string(),
    minutes: v.number(),
    topic: v.string(),
    taskId: v.optional(v.id("todos")),
    taskName: v.optional(v.string()),
    subTaskId: v.optional(v.string()),
    subTaskName: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await addPomoForUser(ctx, userId, args);
  },
});

export const update = mutation({
  args: {
    id: v.id("pomoSessions"),
    notes: v.optional(v.union(v.string(), v.null())),
    topic: v.optional(v.string()),
    taskId: v.optional(v.union(v.id("todos"), v.null())),
    taskName: v.optional(v.union(v.string(), v.null())),
    subTaskId: v.optional(v.union(v.string(), v.null())),
    subTaskName: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await updatePomoForUser(ctx, userId, args);
  },
});

export const remove = mutation({
  args: {
    id: v.id("pomoSessions"),
  },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await removePomoForUser(ctx, userId, id);
  },
});

export const clearAll = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await clearAllPomoForUser(ctx, userId);
  },
});

/** Bulk import browser-side guest sessions when a guest signs in. */
export const importMany = mutation({
  args: {
    items: v.array(
      v.object({
        date: v.string(),
        time: v.string(),
        minutes: v.number(),
        topic: v.string(),
        taskId: v.optional(v.id("todos")),
        taskName: v.optional(v.string()),
        subTaskId: v.optional(v.string()),
        subTaskName: v.optional(v.string()),
        notes: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, { items }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    if (items.length > 1000) throw new Error("Too many sessions to import");

    // Idempotent: identify a session by its content so a retried import (or a
    // second tab) links existing rows instead of duplicating them.
    const existing = await ctx.db
      .query("pomoSessions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const keyOf = (
      date: string,
      time: string,
      minutes: number,
      topic: string,
      taskName?: string,
    ) => [date, time, minutes, topic, taskName ?? ""].join("\u0000");
    const byKey = new Map<
      string,
      { id: Id<"pomoSessions">; taskId?: Id<"todos">; subTaskId?: string; notes?: string }
    >();
    for (const session of existing) {
      byKey.set(
        keyOf(session.date, session.time, session.minutes, session.topic, session.taskName),
        {
          id: session._id,
          taskId: session.taskId,
          subTaskId: session.subTaskId,
          notes: session.notes,
        },
      );
    }

    let imported = 0;
    for (const item of items) {
      if (!isYmd(item.date)) continue;
      const time = tryNormalizeTime(item.time);
      if (!time) continue;
      const minutes = normalizeMinutes(item.minutes);
      const topic = item.topic.trim() || "Work";
      let taskId = item.taskId;
      let taskName = item.taskName?.trim() || undefined;
      let subTaskId = item.subTaskId?.trim() || undefined;
      let subTaskName = item.subTaskName?.trim() || undefined;
      const notes = item.notes?.trim() || undefined;
      if (taskId) {
        const todo = await ctx.db.get(taskId);
        if (!todo || todo.userId !== userId) {
          taskId = undefined;
          subTaskId = undefined;
        } else {
          if (!taskName) taskName = todo.title;
          if (subTaskId) {
            const subTask = (todo.subTasks ?? []).find((s) => s.id === subTaskId);
            if (subTask) {
              if (!subTaskName) subTaskName = subTask.title;
            } else {
              subTaskId = undefined;
            }
          }
        }
      } else {
        subTaskId = undefined;
      }

      const key = keyOf(item.date, time, minutes, topic, taskName);
      const duplicate = byKey.get(key);
      if (duplicate) {
        const patch: Record<string, unknown> = {};
        if (taskId && !duplicate.taskId) {
          patch.taskId = taskId;
          patch.taskName = taskName;
          duplicate.taskId = taskId;
        }
        if (subTaskId && !duplicate.subTaskId && (taskId || duplicate.taskId)) {
          patch.subTaskId = subTaskId;
          patch.subTaskName = subTaskName;
          duplicate.subTaskId = subTaskId;
        }
        if (notes && !duplicate.notes) {
          patch.notes = notes;
          duplicate.notes = notes;
        }
        if (Object.keys(patch).length > 0) {
          await ctx.db.patch(duplicate.id, patch);
        }
        continue;
      }

      const id = await ctx.db.insert("pomoSessions", {
        userId,
        date: item.date,
        time,
        minutes,
        topic,
        taskId,
        taskName,
        subTaskId,
        subTaskName,
        notes,
        createdAt: Date.now(),
      });
      byKey.set(key, { id, taskId, subTaskId, notes });
      imported++;
    }
    return { imported };
  },
});
