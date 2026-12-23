import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { matchModuleFromList } from "./moduleMatcher";
import { assertSafePatterns, matchesPattern } from "./lib/patterns";

export async function listModulesForUser(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db
    .query("modules")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
}

export async function createModuleForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { name: string; patterns: string[]; color?: string },
) {
  const trimmed = args.name.trim();
  if (!trimmed) throw new Error("Module name is required");
  assertSafePatterns(args.patterns);
  return await ctx.db.insert("modules", {
    userId,
    name: trimmed,
    patterns: args.patterns.map((p) => p.trim()).filter(Boolean),
    color: args.color,
  });
}

export async function updateModuleForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    id: Id<"modules">;
    name?: string;
    patterns?: string[];
    color?: string | null;
  },
) {
  const mod = await ctx.db.get(args.id);
  if (!mod || mod.userId !== userId) throw new Error("Not found");

  const patch: Record<string, unknown> = {};
  if (args.name !== undefined) {
    const trimmed = args.name.trim();
    if (!trimmed) throw new Error("Module name is required");
    patch.name = trimmed;
  }
  if (args.patterns !== undefined) {
    assertSafePatterns(args.patterns);
    patch.patterns = args.patterns.map((p) => p.trim()).filter(Boolean);
  }
  if (args.color !== undefined) patch.color = args.color ?? undefined;
  if (Object.keys(patch).length > 0) await ctx.db.patch(args.id, patch);
}

export async function removeModuleForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: Id<"modules">,
) {
  const mod = await ctx.db.get(id);
  if (!mod || mod.userId !== userId) throw new Error("Not found");

  const events = await ctx.db
    .query("timetableEvents")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const event of events) {
    if (event.moduleId === id) {
      await ctx.db.patch(event._id, { moduleId: undefined });
    }
  }

  const todos = await ctx.db
    .query("todos")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const todo of todos) {
    if (todo.moduleId === id) {
      await ctx.db.patch(todo._id, { moduleId: undefined });
    }
  }

  const exams = await ctx.db
    .query("exams")
    .withIndex("by_module", (q) => q.eq("moduleId", id))
    .collect();
  for (const exam of exams) {
    if (exam.userId === userId) {
      await ctx.db.patch(exam._id, { moduleId: undefined });
    }
  }

  await ctx.db.delete(id);
}

export async function assignEventModuleForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { eventId: Id<"timetableEvents">; moduleId?: Id<"modules"> },
) {
  const event = await ctx.db.get(args.eventId);
  if (!event || event.userId !== userId) throw new Error("Not found");
  if (args.moduleId) {
    const mod = await ctx.db.get(args.moduleId);
    if (!mod || mod.userId !== userId) throw new Error("Module not found");
  }
  await ctx.db.patch(args.eventId, { moduleId: args.moduleId });
}

export async function autoAssignModulesForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
) {
  let assigned = 0;

  const [modules, events, todos] = await Promise.all([
    ctx.db
      .query("modules")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    ctx.db
      .query("timetableEvents")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    ctx.db
      .query("todos")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  ]);

  const eventModuleById = new Map<Id<"timetableEvents">, Id<"modules"> | undefined>();

  for (const event of events) {
    const matchedId = matchModuleFromList(modules, event.title);
    const effectiveModuleId = matchedId ?? event.moduleId;
    eventModuleById.set(event._id, effectiveModuleId);
    if (matchedId && event.moduleId !== matchedId) {
      await ctx.db.patch(event._id, { moduleId: matchedId });
      assigned++;
    }
  }

  for (const todo of todos) {
    if (todo.moduleId) continue;
    if (todo.linkedEventId) {
      const parentModuleId = eventModuleById.get(todo.linkedEventId);
      if (parentModuleId) {
        await ctx.db.patch(todo._id, { moduleId: parentModuleId });
        assigned++;
        continue;
      }
    }
    const matchedId = matchModuleFromList(modules, todo.title);
    if (matchedId) {
      await ctx.db.patch(todo._id, { moduleId: matchedId });
      assigned++;
    }
  }

  return { assigned };
}

export async function categorizeEventsAndLearnForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    moduleId: Id<"modules">;
    eventIds: Id<"timetableEvents">[];
    learnedPattern?: string;
    autoApplyLearned?: boolean;
  },
) {
  const mod = await ctx.db.get(args.moduleId);
  if (!mod || mod.userId !== userId) throw new Error("Module not found");

  const trimmedPattern = args.learnedPattern?.trim() ?? "";
  if (trimmedPattern) {
    assertSafePatterns([trimmedPattern]);
  }

  const assignedEventIds: Id<"timetableEvents">[] = [];
  const previousEventAssignments: {
    eventId: Id<"timetableEvents">;
    previousModuleId?: Id<"modules">;
  }[] = [];
  const newlyAssignedEventIdSet = new Set<Id<"timetableEvents">>();

  for (const eventId of args.eventIds) {
    if (newlyAssignedEventIdSet.has(eventId)) continue;
    const event = await ctx.db.get(eventId);
    if (!event || event.userId !== userId) throw new Error("Not found");
    previousEventAssignments.push({
      eventId,
      previousModuleId: event.moduleId,
    });
    await ctx.db.patch(eventId, { moduleId: args.moduleId });
    assignedEventIds.push(eventId);
    newlyAssignedEventIdSet.add(eventId);
  }

  let addedPattern: string | null = null;
  if (
    trimmedPattern &&
    !mod.patterns.some((p) => p.trim().toLowerCase() === trimmedPattern.toLowerCase())
  ) {
    await ctx.db.patch(args.moduleId, {
      patterns: [...mod.patterns, trimmedPattern],
    });
    addedPattern = trimmedPattern;
  }

  const autoMatchedEventIds: Id<"timetableEvents">[] = [];
  const autoMatchedTodoIds: Id<"todos">[] = [];

  if (trimmedPattern && args.autoApplyLearned !== false) {
    const [events, todos] = await Promise.all([
      ctx.db
        .query("timetableEvents")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect(),
      ctx.db
        .query("todos")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .collect(),
    ]);

    for (const event of events) {
      if (newlyAssignedEventIdSet.has(event._id) || event.moduleId) continue;
      if (matchesPattern(trimmedPattern, event.title)) {
        await ctx.db.patch(event._id, { moduleId: args.moduleId });
        autoMatchedEventIds.push(event._id);
      }
    }

    for (const todo of todos) {
      if (todo.moduleId) continue;
      const linkedToAssigned = Boolean(
        todo.linkedEventId && newlyAssignedEventIdSet.has(todo.linkedEventId),
      );
      if (linkedToAssigned || matchesPattern(trimmedPattern, todo.title)) {
        await ctx.db.patch(todo._id, { moduleId: args.moduleId });
        autoMatchedTodoIds.push(todo._id);
      }
    }
  }

  return {
    assignedEventIds,
    autoMatchedEventIds,
    autoMatchedTodoIds,
    addedPattern,
    previousEventAssignments,
  };
}

export async function undoCategorizeAndLearnForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    moduleId: Id<"modules">;
    removePattern?: string;
    restoreEvents: {
      eventId: Id<"timetableEvents">;
      previousModuleId?: Id<"modules">;
    }[];
    clearTodoIds: Id<"todos">[];
  },
) {
  const mod = await ctx.db.get(args.moduleId);
  if (!mod || mod.userId !== userId) throw new Error("Module not found");

  for (const item of args.restoreEvents) {
    const event = await ctx.db.get(item.eventId);
    if (!event || event.userId !== userId) continue;
    let nextModuleId = item.previousModuleId;
    if (nextModuleId) {
      const prevMod = await ctx.db.get(nextModuleId);
      if (!prevMod || prevMod.userId !== userId) {
        nextModuleId = undefined;
      }
    }
    await ctx.db.patch(item.eventId, { moduleId: nextModuleId });
  }

  for (const todoId of args.clearTodoIds) {
    const todo = await ctx.db.get(todoId);
    if (!todo || todo.userId !== userId) continue;
    await ctx.db.patch(todoId, { moduleId: undefined });
  }

  const patternToRemove = args.removePattern?.trim();
  if (patternToRemove) {
    const nextPatterns = mod.patterns.filter(
      (p) => p.trim().toLowerCase() !== patternToRemove.toLowerCase(),
    );
    if (nextPatterns.length !== mod.patterns.length) {
      await ctx.db.patch(args.moduleId, { patterns: nextPatterns });
    }
  }
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await listModulesForUser(ctx, userId);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    patterns: v.array(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await createModuleForUser(ctx, userId, args);
  },
});

export const update = mutation({
  args: {
    id: v.id("modules"),
    name: v.optional(v.string()),
    patterns: v.optional(v.array(v.string())),
    color: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await updateModuleForUser(ctx, userId, args);
  },
});

/** Delete a module and clear its reference everywhere (no dangling moduleId). */
export const remove = mutation({
  args: { id: v.id("modules") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await removeModuleForUser(ctx, userId, id);
  },
});

export const assignEvent = mutation({
  args: {
    eventId: v.id("timetableEvents"),
    moduleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await assignEventModuleForUser(ctx, userId, args);
  },
});

export const autoAssignAll = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await autoAssignModulesForUser(ctx, userId);
  },
});

export const categorizeEventsAndLearn = mutation({
  args: {
    moduleId: v.id("modules"),
    eventIds: v.array(v.id("timetableEvents")),
    learnedPattern: v.optional(v.string()),
    autoApplyLearned: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await categorizeEventsAndLearnForUser(ctx, userId, args);
  },
});

export const undoCategorizeAndLearn = mutation({
  args: {
    moduleId: v.id("modules"),
    removePattern: v.optional(v.string()),
    restoreEvents: v.array(
      v.object({
        eventId: v.id("timetableEvents"),
        previousModuleId: v.optional(v.id("modules")),
      }),
    ),
    clearTodoIds: v.array(v.id("todos")),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await undoCategorizeAndLearnForUser(ctx, userId, args);
  },
});
