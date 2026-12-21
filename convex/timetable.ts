import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { removeEventsWithDependents } from "./lib/cleanup";
import { isYmd } from "./lib/dates";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function requireTime(value: string, field: string): string {
  if (!TIME_RE.test(value)) throw new Error(`Invalid ${field}`);
  return value;
}

function optionalDate(value: string | undefined, field: string): string | undefined {
  if (!value) return undefined;
  if (!isYmd(value)) throw new Error(`Invalid ${field}`);
  return value;
}

export async function listEventsForUser(ctx: QueryCtx, userId: Id<"users">) {
  const [events, modules] = await Promise.all([
    ctx.db
      .query("timetableEvents")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    ctx.db
      .query("modules")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  ]);
  const moduleMap = new Map(modules.map((m) => [m._id, m]));
  return events.map((event) => {
    const mod = event.moduleId ? moduleMap.get(event.moduleId) : undefined;
    return { ...event, moduleName: mod?.name, moduleColor: mod?.color };
  });
}

export async function getEventsForDateForUser(
  ctx: QueryCtx,
  userId: Id<"users">,
  date: string,
  dayOfWeek: number,
) {
  if (!isYmd(date)) throw new Error("Invalid date");

  const [ignoredItems, allEvents, occurrences] = await Promise.all([
    ctx.db
      .query("ignoredEventTitles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    ctx.db
      .query("timetableEvents")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    ctx.db
      .query("occurrences")
      .withIndex("by_user_date", (q) =>
        q.eq("userId", userId).eq("date", date),
      )
      .collect(),
  ]);
  const ignoredSet = new Set(ignoredItems.map((i) => i.title.toLowerCase()));

  const todayEvents = allEvents.filter((event) => {
    if (ignoredSet.has(event.title.toLowerCase())) return false;
    if (event.isRecurring) {
      return (
        event.dayOfWeek === dayOfWeek &&
        event.recurrenceStart !== undefined &&
        event.recurrenceStart <= date &&
        (!event.recurrenceEnd || event.recurrenceEnd >= date)
      );
    }
    return event.specificDate === date;
  });

  todayEvents.sort((a, b) => a.startTime.localeCompare(b.startTime));

  const occurrenceByEventId = new Map(occurrences.map((o) => [o.eventId, o]));

  const moduleIds = [...new Set(todayEvents.map((e) => e.moduleId).filter(Boolean))];
  const todoIds = [
    ...new Set(
      occurrences
        .filter((o) => o.todoId && (o.status === "todo" || o.status === "done"))
        .map((o) => o.todoId!),
    ),
  ];

  const [moduleDocs, todoDocs] = await Promise.all([
    Promise.all(moduleIds.map((id) => ctx.db.get(id!))),
    Promise.all(todoIds.map((id) => ctx.db.get(id!))),
  ]);

  const modMap = new Map(moduleDocs.filter(Boolean).map((m) => [m!._id, m]));
  const todoMap = new Map(todoDocs.filter(Boolean).map((t) => [t!._id, t]));

  return todayEvents.map((event) => {
    const mod = event.moduleId ? modMap.get(event.moduleId) : undefined;
    const occ = occurrenceByEventId.get(event._id) ?? null;
    if (!occ) {
      return { ...event, moduleName: mod?.name, moduleColor: mod?.color, occurrence: null };
    }

    let linkedTodo = undefined;
    if (occ.todoId) {
      const todo = todoMap.get(occ.todoId);
      if (todo) {
        linkedTodo = {
          _id: todo._id,
          title: todo.title,
          description: todo.description,
          dueDate: todo.dueDate,
          highPriority: todo.highPriority,
          completed: todo.completed,
          category: todo.category,
          subTasks: todo.subTasks,
          manualProgress: todo.manualProgress,
          estimateMinutes: todo.estimateMinutes,
          linkedEventId: todo.linkedEventId,
          moduleId: todo.moduleId,
          examId: todo.examId,
          focusDate: todo.focusDate,
          snoozedUntil: todo.snoozedUntil,
        };
      }
    }

    return {
      ...event,
      moduleName: mod?.name,
      moduleColor: mod?.color,
      occurrence: { ...occ, linkedTodo },
    };
  });
}

export async function createEventForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    title: string;
    description?: string;
    location?: string;
    startTime: string;
    endTime?: string;
    isRecurring: boolean;
    dayOfWeek?: number;
    recurrenceStart?: string;
    recurrenceEnd?: string;
    specificDate?: string;
    color?: string;
    source: "ical" | "manual";
    icalFeedId?: Id<"icalFeeds">;
    icalUid?: string;
    moduleId?: Id<"modules">;
  },
) {
  const title = args.title.trim();
  if (!title) throw new Error("Title is required");
  requireTime(args.startTime, "start time");
  if (args.endTime) {
    requireTime(args.endTime, "end time");
    if (args.endTime < args.startTime) {
      throw new Error("End time is before start time");
    }
  }
  if (args.isRecurring) {
    if (
      args.dayOfWeek === undefined ||
      !Number.isInteger(args.dayOfWeek) ||
      args.dayOfWeek < 0 ||
      args.dayOfWeek > 6
    ) {
      throw new Error("Invalid day of week");
    }
    optionalDate(args.recurrenceStart, "recurrence start");
    optionalDate(args.recurrenceEnd, "recurrence end");
    if (!args.recurrenceStart) throw new Error("Recurrence start is required");
    if (args.recurrenceEnd && args.recurrenceEnd < args.recurrenceStart) {
      throw new Error("Recurrence end is before the start");
    }
  } else {
    optionalDate(args.specificDate, "date");
    if (!args.specificDate) throw new Error("Date is required");
  }
  if (args.moduleId) {
    const mod = await ctx.db.get(args.moduleId);
    if (!mod || mod.userId !== userId) throw new Error("Module not found");
  }
  if (args.icalFeedId) {
    const feed = await ctx.db.get(args.icalFeedId);
    if (!feed || feed.userId !== userId) throw new Error("Feed not found");
  }
  return await ctx.db.insert("timetableEvents", {
    ...args,
    title,
    userId,
  });
}

export async function removeEventForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: Id<"timetableEvents">,
) {
  return await removeEventsWithDependents(ctx, userId, [id]);
}

export async function listFeedsForUser(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db
    .query("icalFeeds")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
}

export async function removeFeedForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: Id<"icalFeeds">,
) {
  const feed = await ctx.db.get(id);
  if (!feed || feed.userId !== userId) throw new Error("Not found");

  const events = await ctx.db
    .query("timetableEvents")
    .withIndex("by_feed", (q) => q.eq("icalFeedId", id))
    .collect();

  const result = await removeEventsWithDependents(
    ctx,
    userId,
    events.map((event) => event._id),
  );
  await ctx.db.delete(id);
  return result;
}

// Get all timetable events for the current user
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await listEventsForUser(ctx, userId);
  },
});

// Get events that occur on a specific date (combines recurring + one-off)
export const getForDate = query({
  args: { date: v.string(), dayOfWeek: v.number() },
  handler: async (ctx, { date, dayOfWeek }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await getEventsForDateForUser(ctx, userId, date, dayOfWeek);
  },
});

export const create = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    location: v.optional(v.string()),
    startTime: v.string(),
    endTime: v.optional(v.string()),
    isRecurring: v.boolean(),
    dayOfWeek: v.optional(v.number()),
    recurrenceStart: v.optional(v.string()),
    recurrenceEnd: v.optional(v.string()),
    specificDate: v.optional(v.string()),
    color: v.optional(v.string()),
    source: v.union(v.literal("ical"), v.literal("manual")),
    icalFeedId: v.optional(v.id("icalFeeds")),
    icalUid: v.optional(v.string()),
    moduleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await createEventForUser(ctx, userId, args);
  },
});

export const remove = mutation({
  args: { id: v.id("timetableEvents") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await removeEventForUser(ctx, userId, id);
  },
});

// List all ICS feeds
export const listFeeds = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await listFeedsForUser(ctx, userId);
  },
});

/** Delete a feed and everything imported from it, preserving task content. */
export const removeFeed = mutation({
  args: { id: v.id("icalFeeds") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await removeFeedForUser(ctx, userId, id);
  },
});
