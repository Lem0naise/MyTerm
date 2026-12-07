import { mutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id, Doc } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  catchupDescription,
  catchupTitle,
  isCatchupCandidate,
  normalizeLookbackDays,
  pastOccurrenceDates,
} from "./lib/catchup";
import { isYmd } from "./lib/dates";

/** The status a setStatus call may request; "todo" is only reachable via convertToTodo. */
const SETTABLE_STATUS = v.union(
  v.literal("pending"),
  v.literal("done"),
  v.literal("skipped"),
);

async function getOwnedEvent(
  ctx: MutationCtx,
  userId: Id<"users">,
  eventId: Id<"timetableEvents">,
): Promise<Doc<"timetableEvents">> {
  const event = await ctx.db.get(eventId);
  if (!event || event.userId !== userId) throw new Error("Event not found");
  return event;
}

async function findOccurrence(
  ctx: MutationCtx,
  userId: Id<"users">,
  eventId: Id<"timetableEvents">,
  date: string,
) {
  return await ctx.db
    .query("occurrences")
    .withIndex("by_user_event_date", (q) =>
      q.eq("userId", userId).eq("eventId", eventId).eq("date", date),
    )
    .unique();
}

/** The occurrence's linked catch-up task, when it still exists for this user. */
async function getLinkedTodo(
  ctx: MutationCtx,
  userId: Id<"users">,
  occurrence: Doc<"occurrences"> | null,
) {
  if (!occurrence?.todoId) return undefined;
  const todo = await ctx.db.get(occurrence.todoId);
  return todo && todo.userId === userId ? todo : undefined;
}

function requireDate(date: string): string {
  if (!isYmd(date)) throw new Error("Invalid date");
  return date;
}

async function createCatchupTodo(
  ctx: MutationCtx,
  userId: Id<"users">,
  event: Doc<"timetableEvents">,
  date: string,
  today: string,
  occurrenceId: Id<"occurrences">,
  options: { highPriority?: boolean; dueDate?: string; moduleName?: string } = {},
): Promise<Id<"todos">> {
  const moduleName =
    options.moduleName !== undefined
      ? options.moduleName
      : event.moduleId
        ? (await ctx.db.get(event.moduleId))?.name
        : undefined;
  const dueDate =
    options.dueDate && isYmd(options.dueDate)
      ? options.dueDate
      : date < today
        ? today
        : date;

  const todoId = await ctx.db.insert("todos", {
    userId,
    title: catchupTitle(moduleName, date, event.title),
    description: catchupDescription(date, event.description),
    dueDate,
    highPriority: options.highPriority ?? false,
    completed: false,
    sourceOccurrenceId: occurrenceId,
    category: "lecture_catchup",
    createdAt: Date.now(),
    moduleId: event.moduleId,
  });
  return todoId;
}

async function setTodoCompleted(
  ctx: MutationCtx,
  userId: Id<"users">,
  todoId: Id<"todos">,
  completed: boolean,
): Promise<void> {
  const todo = await ctx.db.get(todoId);
  if (!todo || todo.userId !== userId) return;
  await ctx.db.patch(todoId, {
    completed,
    completedAt: completed ? Date.now() : undefined,
  });
}

export async function setOccurrenceStatusForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    eventId: Id<"timetableEvents">;
    date: string;
    status: "pending" | "done" | "skipped";
  },
) {
  await getOwnedEvent(ctx, userId, args.eventId);
  requireDate(args.date);

  const existing = await findOccurrence(ctx, userId, args.eventId, args.date);
  const linkedTodo = await getLinkedTodo(ctx, userId, existing);

  if (args.status === "skipped" && linkedTodo) {
    throw new Error("Remove the catch-up task before skipping this lecture.");
  }

  const finalStatus =
    args.status === "pending" && linkedTodo ? "todo" : args.status;

  let occurrenceId: Id<"occurrences">;
  if (existing) {
    occurrenceId = existing._id;
    await ctx.db.patch(occurrenceId, {
      status: finalStatus,
      completedAt: args.status === "done" ? Date.now() : undefined,
      todoId: linkedTodo ? existing.todoId : undefined,
    });
  } else {
    occurrenceId = await ctx.db.insert("occurrences", {
      userId,
      eventId: args.eventId,
      date: args.date,
      status: finalStatus,
      completedAt: args.status === "done" ? Date.now() : undefined,
    });
  }

  if (linkedTodo) {
    await setTodoCompleted(
      ctx,
      userId,
      linkedTodo._id,
      finalStatus === "done",
    );
  }

  return { occurrenceId, status: finalStatus };
}

export async function convertOccurrenceToTodoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    eventId: Id<"timetableEvents">;
    date: string;
    dueDate?: string;
    highPriority?: boolean;
    today?: string;
  },
) {
  const event = await getOwnedEvent(ctx, userId, args.eventId);
  requireDate(args.date);
  const localToday = args.today && isYmd(args.today) ? args.today : args.date;

  const existing = await findOccurrence(ctx, userId, args.eventId, args.date);

  if (existing?.todoId) {
    const todo = await ctx.db.get(existing.todoId);
    if (todo && todo.userId === userId) {
      await ctx.db.patch(existing._id, { status: "todo", completedAt: undefined });
      await ctx.db.patch(todo._id, { completed: false, completedAt: undefined });
      return todo._id;
    }
  }

  const occurrenceId =
    existing?._id ??
    (await ctx.db.insert("occurrences", {
      userId,
      eventId: args.eventId,
      date: args.date,
      status: "todo",
    }));

  const todoId = await createCatchupTodo(
    ctx,
    userId,
    event,
    args.date,
    localToday,
    occurrenceId,
    { highPriority: args.highPriority, dueDate: args.dueDate },
  );

  await ctx.db.patch(occurrenceId, {
    status: "todo",
    todoId,
    completedAt: undefined,
  });

  return todoId;
}

export async function unlinkOccurrenceTodoForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { eventId: Id<"timetableEvents">; date: string },
) {
  await getOwnedEvent(ctx, userId, args.eventId);
  requireDate(args.date);

  const existing = await findOccurrence(ctx, userId, args.eventId, args.date);
  if (!existing) return { deleted: false };

  let deleted = false;
  if (existing.todoId) {
    const todo = await ctx.db.get(existing.todoId);
    if (todo && todo.userId === userId && todo.sourceOccurrenceId === existing._id) {
      await ctx.db.delete(todo._id);
      deleted = true;
    }
  }

  await ctx.db.patch(existing._id, {
    status: existing.status === "done" ? "done" : "skipped",
    todoId: undefined,
    completedAt: existing.status === "done" ? existing.completedAt : undefined,
  });

  return { deleted };
}

export async function processMissedEventsForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { today: string; lookbackDays?: number },
) {
  requireDate(args.today);
  const days = normalizeLookbackDays(args.lookbackDays);

  const [ignoredItems, events, allOccurrences, modules] = await Promise.all([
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
      .withIndex("by_user_date", (q) => q.eq("userId", userId).lt("date", args.today))
      .collect(),
    ctx.db
      .query("modules")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  ]);
  const ignoredSet = new Set(ignoredItems.map((i) => i.title.toLowerCase()));
  const moduleNameById = new Map(modules.map((m) => [m._id, m.name]));
  const occurrenceByKey = new Map(
    allOccurrences.map((occ) => [`${occ.eventId}:${occ.date}`, occ]),
  );

  let created = 0;

  for (const event of events) {
    if (ignoredSet.has(event.title.toLowerCase())) continue;

    const dates = pastOccurrenceDates(event, args.today, days);
    if (dates.length === 0) continue;

    for (const date of dates) {
      const existing = occurrenceByKey.get(`${event._id}:${date}`) ?? null;
      if (existing) {
        const linkedTodo = await getLinkedTodo(ctx, userId, existing);
        if (existing.status === "todo" && !linkedTodo) {
          await ctx.db.patch(existing._id, {
            status: "skipped",
            todoId: undefined,
            completedAt: undefined,
          });
          continue;
        }
        if (!isCatchupCandidate(existing.status)) continue;
        if (linkedTodo) continue;
        if (existing.todoId) {
          await ctx.db.patch(existing._id, { todoId: undefined });
        }
      }

      if (event.isRecurring) {
        if (event.recurrenceStart && event.recurrenceStart > date) continue;
        if (event.recurrenceEnd && event.recurrenceEnd < date) continue;
      }

      const occurrenceId =
        existing?._id ??
        (await ctx.db.insert("occurrences", {
          userId,
          eventId: event._id,
          date,
          status: "todo",
        }));

      const todoId = await createCatchupTodo(
        ctx,
        userId,
        event,
        date,
        args.today,
        occurrenceId,
        {
          moduleName: event.moduleId ? moduleNameById.get(event.moduleId) : undefined,
        },
      );
      await ctx.db.patch(occurrenceId, {
        status: "todo",
        todoId,
        completedAt: undefined,
      });
      created++;
    }
  }

  return created;
}

/**
 * Mark a lecture done / pending / skipped. Linked catch-up todo state is synced
 * in the same transaction so the two views can never disagree.
 */
export const setStatus = mutation({
  args: {
    eventId: v.id("timetableEvents"),
    date: v.string(),
    status: SETTABLE_STATUS,
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await setOccurrenceStatusForUser(ctx, userId, args);
  },
});

/** Add (or open) the catch-up todo for a lecture occurrence. */
export const convertToTodo = mutation({
  args: {
    eventId: v.id("timetableEvents"),
    date: v.string(),
    dueDate: v.optional(v.string()),
    highPriority: v.optional(v.boolean()),
    /** The client's local "today"; keeps past catch-ups due today, not overdue. */
    today: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await convertOccurrenceToTodoForUser(ctx, userId, args);
  },
});

/**
 * Remove the catch-up task for a lecture. The lecture becomes "skipped" so the
 * auto-processor never recreates the task; a done lecture stays done.
 */
export const unlinkTodo = mutation({
  args: {
    eventId: v.id("timetableEvents"),
    date: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await unlinkOccurrenceTodoForUser(ctx, userId, args);
  },
});

/**
 * Create catch-up todos for past unresolved occurrences. Runs at most once per
 * user per day from the client, but is itself idempotent.
 */
export const processMissedEvents = mutation({
  args: {
    today: v.string(),
    lookbackDays: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await processMissedEventsForUser(ctx, userId, args);
  },
});
