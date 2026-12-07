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
  },
) {
  if (!isYmd(args.date)) throw new Error("Invalid date");

  // A task may have been deleted while the timer ran; keep the session and
  // drop the dangling link instead of failing the save.
  let taskId: Id<"todos"> | undefined = args.taskId;
  let taskName = args.taskName?.trim() || undefined;
  if (taskId) {
    const todo = await ctx.db.get(taskId);
    if (!todo || todo.userId !== userId) {
      taskId = undefined;
      taskName = undefined;
    } else if (!taskName) {
      taskName = todo.title;
    }
  }

  return await ctx.db.insert("pomoSessions", {
    userId,
    date: args.date,
    time: normalizeTime(args.time),
    minutes: normalizeMinutes(args.minutes),
    topic: args.topic.trim() || "Work",
    taskId,
    taskName,
    createdAt: Date.now(),
  });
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
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await addPomoForUser(ctx, userId, args);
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
      { id: Id<"pomoSessions">; taskId?: Id<"todos"> }
    >();
    for (const session of existing) {
      byKey.set(
        keyOf(session.date, session.time, session.minutes, session.topic, session.taskName),
        { id: session._id, taskId: session.taskId },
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
      if (taskId) {
        const todo = await ctx.db.get(taskId);
        if (!todo || todo.userId !== userId) {
          taskId = undefined;
        } else if (!taskName) {
          taskName = todo.title;
        }
      }

      const key = keyOf(item.date, time, minutes, topic, taskName);
      const duplicate = byKey.get(key);
      if (duplicate) {
        // A previous attempt imported the session without its task link.
        if (taskId && !duplicate.taskId) {
          await ctx.db.patch(duplicate.id, { taskId, taskName });
          duplicate.taskId = taskId;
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
        createdAt: Date.now(),
      });
      byKey.set(key, { id, taskId });
      imported++;
    }
    return { imported };
  },
});
