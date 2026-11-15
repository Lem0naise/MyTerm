import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/**
 * Find the first user module whose regex patterns match a title.
 * Invalid user-entered regexes are skipped rather than throwing.
 */
export async function matchModuleByTitle(
  ctx: MutationCtx,
  userId: Id<"users">,
  title: string,
): Promise<Id<"modules"> | undefined> {
  const modules = await ctx.db
    .query("modules")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const mod of modules) {
    for (const pattern of mod.patterns) {
      try {
        if (new RegExp(pattern, "i").test(title)) {
          return mod._id;
        }
      } catch {
        // Skip invalid regex
      }
    }
  }
  return undefined;
}
