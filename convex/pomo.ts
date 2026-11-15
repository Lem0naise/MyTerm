import { query, mutation } from "./_generated/server";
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

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await ctx.db
      .query("pomoSessions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();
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
  },
});

export const remove = mutation({
  args: {
    id: v.id("pomoSessions"),
  },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const session = await ctx.db.get(id);
    if (!session || session.userId !== userId) throw new Error("Not found");
    await ctx.db.delete(id);
  },
});

export const clearAll = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const sessions = await ctx.db
      .query("pomoSessions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    for (const s of sessions) {
      await ctx.db.delete(s._id);
    }
    return sessions.length;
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
        taskName: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, { items }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    if (items.length > 1000) throw new Error("Too many sessions to import");

    let imported = 0;
    for (const item of items) {
      if (!isYmd(item.date)) continue;
      await ctx.db.insert("pomoSessions", {
        userId,
        date: item.date,
        time: normalizeTime(item.time),
        minutes: normalizeMinutes(item.minutes),
        topic: item.topic.trim() || "Work",
        taskName: item.taskName?.trim() || undefined,
        createdAt: Date.now(),
      });
      imported++;
    }
    return imported;
  },
});
