import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";

export async function listIgnoredForUser(ctx: QueryCtx, userId: Id<"users">) {
  return await ctx.db
    .query("ignoredEventTitles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
}

export async function addIgnoredForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  title: string,
) {
  const trimmed = title.trim();
  if (!trimmed) return;
  const existing = await ctx.db
    .query("ignoredEventTitles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  if (existing.some((e) => e.title.toLowerCase() === trimmed.toLowerCase())) {
    return;
  }
  return await ctx.db.insert("ignoredEventTitles", { userId, title: trimmed });
}

export async function removeIgnoredForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: Id<"ignoredEventTitles">,
) {
  const item = await ctx.db.get(id);
  if (!item || item.userId !== userId) throw new Error("Not found");
  await ctx.db.delete(id);
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await listIgnoredForUser(ctx, userId);
  },
});

export const add = mutation({
  args: { title: v.string() },
  handler: async (ctx, { title }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await addIgnoredForUser(ctx, userId, title);
  },
});

export const remove = mutation({
  args: { id: v.id("ignoredEventTitles") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    await removeIgnoredForUser(ctx, userId, id);
  },
});
