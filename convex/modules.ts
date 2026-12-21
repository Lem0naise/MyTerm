import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { matchModuleFromList } from "./moduleMatcher";
import { assertSafePatterns } from "./lib/patterns";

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
