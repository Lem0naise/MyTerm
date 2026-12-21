import { query, mutation } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { isYmd } from "./lib/dates";
import type { BlockedRangeLike, DailyBudgetEntry } from "./lib/planning";

const DAILY_BUDGET_VALIDATOR = v.object({
  date: v.string(),
  minutes: v.number(),
});

const BLOCKED_RANGE_VALIDATOR = v.object({
  id: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  label: v.string(),
});

function normalizeBudgetMinutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new Error("Budget minutes must be a non-negative number");
  }
  return Math.min(1440, Math.round(minutes));
}

function sanitizeDailyBudgets(entries: DailyBudgetEntry[]): DailyBudgetEntry[] {
  const byDate = new Map<string, number>();
  for (const entry of entries) {
    const date = entry.date.trim();
    if (!isYmd(date)) throw new Error(`Invalid daily budget date: ${entry.date}`);
    byDate.set(date, normalizeBudgetMinutes(entry.minutes));
  }
  return [...byDate.entries()]
    .map(([date, minutes]) => ({ date, minutes }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function sanitizeBlockedRanges(ranges: BlockedRangeLike[]): BlockedRangeLike[] {
  const out: BlockedRangeLike[] = [];
  for (const range of ranges) {
    const id = range.id.trim();
    const startDate = range.startDate.trim();
    const endDate = range.endDate.trim();
    const label = range.label.trim();
    if (!id) throw new Error("Blocked range id is required");
    if (!isYmd(startDate) || !isYmd(endDate)) {
      throw new Error("Invalid blocked range date (expected YYYY-MM-DD)");
    }
    if (startDate > endDate) {
      throw new Error("Blocked range startDate must be on or before endDate");
    }
    out.push({ id, startDate, endDate, label: label || "Blocked" });
  }
  return out.sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate),
  );
}

async function getPlanningDoc(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  return await ctx.db
    .query("userPlanning")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
}

export async function getPlanningForUser(ctx: QueryCtx, userId: Id<"users">) {
  const doc = await getPlanningDoc(ctx, userId);
  return {
    defaultDailyBudgetMinutes: doc?.defaultDailyBudgetMinutes ?? null,
    dailyBudgets: doc?.dailyBudgets ?? [],
    blockedRanges: doc?.blockedRanges ?? [],
    autoFillPlannedToMyDay: doc?.autoFillPlannedToMyDay ?? true,
  };
}

export async function updatePlanningForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: {
    defaultDailyBudgetMinutes?: number | null;
    dailyBudgets?: DailyBudgetEntry[];
    blockedRanges?: BlockedRangeLike[];
    autoFillPlannedToMyDay?: boolean;
  },
) {
  const existing = await getPlanningDoc(ctx, userId);
  const patch: Record<string, unknown> = {};

  if (args.defaultDailyBudgetMinutes !== undefined) {
    patch.defaultDailyBudgetMinutes =
      args.defaultDailyBudgetMinutes === null
        ? undefined
        : normalizeBudgetMinutes(args.defaultDailyBudgetMinutes);
  }
  if (args.dailyBudgets !== undefined) {
    patch.dailyBudgets = sanitizeDailyBudgets(args.dailyBudgets);
  }
  if (args.blockedRanges !== undefined) {
    patch.blockedRanges = sanitizeBlockedRanges(args.blockedRanges);
  }
  if (args.autoFillPlannedToMyDay !== undefined) {
    patch.autoFillPlannedToMyDay = args.autoFillPlannedToMyDay;
  }

  if (existing) {
    if (Object.keys(patch).length > 0) await ctx.db.patch(existing._id, patch);
  } else {
    await ctx.db.insert("userPlanning", {
      userId,
      defaultDailyBudgetMinutes:
        typeof patch.defaultDailyBudgetMinutes === "number"
          ? patch.defaultDailyBudgetMinutes
          : undefined,
      dailyBudgets: (patch.dailyBudgets as DailyBudgetEntry[] | undefined) ?? [],
      blockedRanges: (patch.blockedRanges as BlockedRangeLike[] | undefined) ?? [],
      autoFillPlannedToMyDay:
        typeof patch.autoFillPlannedToMyDay === "boolean"
          ? patch.autoFillPlannedToMyDay
          : true,
    });
  }

  return await getPlanningForUser(ctx, userId);
}

export async function setDailyBudgetForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: { date: string; minutes: number | null },
) {
  const date = args.date.trim();
  if (!isYmd(date)) throw new Error("Invalid date (expected YYYY-MM-DD)");
  const current = await getPlanningForUser(ctx, userId);
  const next = current.dailyBudgets.filter((b) => b.date !== date);
  if (args.minutes !== null) {
    next.push({ date, minutes: normalizeBudgetMinutes(args.minutes) });
  }
  return await updatePlanningForUser(ctx, userId, { dailyBudgets: next });
}

export async function upsertBlockedRangeForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  range: BlockedRangeLike,
) {
  const [validated] = sanitizeBlockedRanges([range]);
  const current = await getPlanningForUser(ctx, userId);
  const next = current.blockedRanges.filter((r) => r.id !== validated.id);
  next.push(validated);
  return await updatePlanningForUser(ctx, userId, { blockedRanges: next });
}

export async function removeBlockedRangeForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  id: string,
) {
  const current = await getPlanningForUser(ctx, userId);
  const next = current.blockedRanges.filter((r) => r.id !== id);
  return await updatePlanningForUser(ctx, userId, { blockedRanges: next });
}

export const get = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await getPlanningForUser(ctx, userId);
  },
});

export const update = mutation({
  args: {
    defaultDailyBudgetMinutes: v.optional(v.union(v.number(), v.null())),
    dailyBudgets: v.optional(v.array(DAILY_BUDGET_VALIDATOR)),
    blockedRanges: v.optional(v.array(BLOCKED_RANGE_VALIDATOR)),
    autoFillPlannedToMyDay: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await updatePlanningForUser(ctx, userId, args);
  },
});

export const setDailyBudget = mutation({
  args: {
    date: v.string(),
    minutes: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await setDailyBudgetForUser(ctx, userId, args);
  },
});

export const upsertBlockedRange = mutation({
  args: BLOCKED_RANGE_VALIDATOR,
  handler: async (ctx, range) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await upsertBlockedRangeForUser(ctx, userId, range);
  },
});

export const removeBlockedRange = mutation({
  args: { id: v.string() },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Not authenticated");
    return await removeBlockedRangeForUser(ctx, userId, id);
  },
});
