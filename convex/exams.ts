import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { isYmd } from "./lib/dates";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function requireDate(value: string): string {
  const trimmed = value.trim();
  if (!isYmd(trimmed)) throw new Error("Invalid exam date (expected YYYY-MM-DD)");
  return trimmed;
}

function optionalTime(value: string | null | undefined): string | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!TIME_RE.test(trimmed)) throw new Error("Invalid exam time (expected HH:MM)");
  return trimmed;
}

function optionalText(value: string | null | undefined): string | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

async function assertModuleOwned(
  ctx: MutationCtx,
  userId: Id<"users">,
  moduleId: Id<"modules">,
): Promise<void> {
  const mod = await ctx.db.get(moduleId);
  if (!mod || mod.userId !== userId) throw new Error("Module not found");
}

export async function listExamsForUser(ctx: QueryCtx, userId: Id<"users">) {
  const [exams, modules] = await Promise.all([
    ctx.db
      .query("exams")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
    ctx.db
      .query("modules")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  ]);
  const modMap = new Map(modules.map((m) => [m._id, m]));
  return exams
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
    .map((exam) => {
      const mod = exam.moduleId ? modMap.get(exam.moduleId) : undefined;
      return {
        ...exam,
        moduleName: mod?.name,
        moduleColor: mod?.color,
      };
    });
}

export async function createExamForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    title: string;
    date: string;
    time?: string;
    endTime?: string;
    location?: string;
    notes?: string;
    moduleId?: Id<"modules">;
  },
) {
  const title = args.title.trim();
  if (!title) throw new Error("Exam title is required");
  if (args.moduleId) await assertModuleOwned(ctx, userId, args.moduleId);
  const time = optionalTime(args.time);
  const endTime = optionalTime(args.endTime);
  if (time && endTime && endTime <= time) {
    throw new Error("Exam end time must be after start time");
  }
  return await ctx.db.insert("exams", {
    userId,
    title,
    date: requireDate(args.date),
    time,
    endTime,
    location: optionalText(args.location),
    notes: optionalText(args.notes),
    moduleId: args.moduleId,
    createdAt: Date.now(),
  });
}

export async function updateExamForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    id: Id<"exams">;
    title?: string;
    date?: string;
    time?: string | null;
    endTime?: string | null;
    location?: string | null;
    notes?: string | null;
    moduleId?: Id<"modules"> | null;
  },
) {
  const exam = await ctx.db.get(args.id);
  if (!exam || exam.userId !== userId) throw new Error("Exam not found");

  const patch: Record<string, unknown> = {};
  if (args.title !== undefined) {
    const title = args.title.trim();
    if (!title) throw new Error("Exam title is required");
    patch.title = title;
  }
  if (args.date !== undefined) patch.date = requireDate(args.date);
  if (args.time !== undefined) patch.time = optionalTime(args.time);
  if (args.endTime !== undefined) patch.endTime = optionalTime(args.endTime);
  const effectiveTime =
    args.time !== undefined ? (patch.time as string | undefined) : exam.time;
  const effectiveEndTime =
    args.endTime !== undefined ? (patch.endTime as string | undefined) : exam.endTime;
  if (effectiveTime && effectiveEndTime && effectiveEndTime <= effectiveTime) {
    throw new Error("Exam end time must be after start time");
  }
  if (args.location !== undefined) patch.location = optionalText(args.location);
  if (args.notes !== undefined) patch.notes = optionalText(args.notes);
  if (args.moduleId !== undefined) {
    if (args.moduleId) {
      await assertModuleOwned(ctx, userId, args.moduleId);
      patch.moduleId = args.moduleId;
    } else {
      patch.moduleId = undefined;
    }
  }

  if (Object.keys(patch).length > 0) await ctx.db.patch(args.id, patch);
}

export async function removeExamForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: Id<"exams">,
) {
  const exam = await ctx.db.get(id);
  if (!exam || exam.userId !== userId) throw new Error("Exam not found");

  const todos = await ctx.db
    .query("todos")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const todo of todos) {
    if (todo.examId === id) {
      await ctx.db.patch(todo._id, { examId: undefined });
    }
  }

  await ctx.db.delete(id);
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await listExamsForUser(ctx, userId);
  },
});

export const create = mutation({
  args: {
    title: v.string(),
    date: v.string(),
    time: v.optional(v.string()),
    endTime: v.optional(v.string()),
    location: v.optional(v.string()),
    notes: v.optional(v.string()),
    moduleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await createExamForUser(ctx, userId, args);
  },
});

export const update = mutation({
  args: {
    id: v.id("exams"),
    title: v.optional(v.string()),
    date: v.optional(v.string()),
    time: v.optional(v.union(v.string(), v.null())),
    endTime: v.optional(v.union(v.string(), v.null())),
    location: v.optional(v.union(v.string(), v.null())),
    notes: v.optional(v.union(v.string(), v.null())),
    moduleId: v.optional(v.union(v.id("modules"), v.null())),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await updateExamForUser(ctx, userId, args);
  },
});

export const remove = mutation({
  args: { id: v.id("exams") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await removeExamForUser(ctx, userId, id);
  },
});
