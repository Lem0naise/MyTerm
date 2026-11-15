import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { matchModuleByTitle } from "./moduleMatcher";
import { assertSafePatterns } from "./lib/patterns";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await ctx.db
      .query("modules")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    patterns: v.array(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, { name, patterns, color }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Module name is required");
    assertSafePatterns(patterns);
    return await ctx.db.insert("modules", {
      userId,
      name: trimmed,
      patterns: patterns.map((p) => p.trim()).filter(Boolean),
      color,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("modules"),
    name: v.optional(v.string()),
    patterns: v.optional(v.array(v.string())),
    color: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, { id, name, patterns, color }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const mod = await ctx.db.get(id);
    if (!mod || mod.userId !== userId) throw new Error("Not found");

    const patch: Record<string, unknown> = {};
    if (name !== undefined) {
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Module name is required");
      patch.name = trimmed;
    }
    if (patterns !== undefined) {
      assertSafePatterns(patterns);
      patch.patterns = patterns.map((p) => p.trim()).filter(Boolean);
    }
    if (color !== undefined) patch.color = color ?? undefined;
    if (Object.keys(patch).length > 0) await ctx.db.patch(id, patch);
  },
});

/** Delete a module and clear its reference everywhere (no dangling moduleId). */
export const remove = mutation({
  args: { id: v.id("modules") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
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

    await ctx.db.delete(id);
  },
});

export const assignEvent = mutation({
  args: {
    eventId: v.id("timetableEvents"),
    moduleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, { eventId, moduleId }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    const event = await ctx.db.get(eventId);
    if (!event || event.userId !== userId) throw new Error("Not found");
    if (moduleId) {
      const mod = await ctx.db.get(moduleId);
      if (!mod || mod.userId !== userId) throw new Error("Module not found");
    }
    await ctx.db.patch(eventId, { moduleId });
  },
});

export const autoAssignAll = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");

    let assigned = 0;

    const events = await ctx.db
      .query("timetableEvents")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    for (const event of events) {
      const matchedId = await matchModuleByTitle(ctx, userId, event.title);
      if (matchedId && event.moduleId !== matchedId) {
        await ctx.db.patch(event._id, { moduleId: matchedId });
        assigned++;
      }
    }

    // Assign todos: inherit from linked event, or match title directly
    const todos = await ctx.db
      .query("todos")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    for (const todo of todos) {
      if (todo.moduleId) continue;
      if (todo.linkedEventId) {
        const parentEvent = await ctx.db.get(todo.linkedEventId);
        if (parentEvent?.moduleId) {
          await ctx.db.patch(todo._id, { moduleId: parentEvent.moduleId });
          assigned++;
          continue;
        }
      }
      const matchedId = await matchModuleByTitle(ctx, userId, todo.title);
      if (matchedId) {
        await ctx.db.patch(todo._id, { moduleId: matchedId });
        assigned++;
      }
    }

    return { assigned };
  },
});
