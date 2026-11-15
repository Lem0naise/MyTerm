// Internal mutation that lives in a plain Convex file (NOT "use node")
// so it can be called from the Node.js action in icsImport.ts.
import { internalMutation } from "./_generated/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { removeEventsWithDependents } from "./lib/cleanup";

export const storeIcsData = internalMutation({
  args: {
    userId: v.id("users"),
    feedUrl: v.string(),
    feedName: v.string(),
    events: v.array(
      v.object({
        uid: v.string(),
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
      })
    ),
  },
  handler: async (ctx, { userId, feedUrl, feedName, events }) => {
    // Create or update the feed record
    const existingFeed = await ctx.db
      .query("icalFeeds")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .filter((q) => q.eq(q.field("url"), feedUrl))
      .unique();

    let feedId: Id<"icalFeeds">;
    if (existingFeed) {
      await ctx.db.patch(existingFeed._id, {
        lastSynced: Date.now(),
        name: feedName,
      });
      feedId = existingFeed._id;
    } else {
      feedId = await ctx.db.insert("icalFeeds", {
        userId,
        url: feedUrl,
        name: feedName,
        lastSynced: Date.now(),
      });
    }

    const modules = await ctx.db
      .query("modules")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    function matchModule(title: string): Id<"modules"> | undefined {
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

    // Upsert by UID so re-importing a feed preserves event ids, and therefore
    // occurrence history and linked catch-up tasks.
    const existingEvents = await ctx.db
      .query("timetableEvents")
      .withIndex("by_feed", (q) => q.eq("icalFeedId", feedId))
      .collect();
    const byUid = new Map<string, (typeof existingEvents)[number]>();
    const bySignature = new Map<string, (typeof existingEvents)[number]>();
    const signature = (
      event: Pick<
        (typeof events)[number],
        | "title"
        | "startTime"
        | "endTime"
        | "isRecurring"
        | "dayOfWeek"
        | "specificDate"
        | "recurrenceStart"
      >,
    ) =>
      [
        event.title,
        event.startTime,
        event.endTime ?? "",
        event.isRecurring,
        event.dayOfWeek ?? "",
        event.specificDate ?? "",
        event.recurrenceStart ?? "",
      ].join("|");
    for (const existing of existingEvents) {
      if (existing.icalUid) byUid.set(existing.icalUid, existing);
      bySignature.set(signature(existing), existing);
    }

    const seenIds = new Set<string>();

    for (const event of events) {
      // Fall back to a stable signature so calendars without UIDs (and older
      // imports with random fallback UIDs) still keep their event identity.
      const existing =
        byUid.get(event.uid) ?? bySignature.get(signature(event));
      if (existing) seenIds.add(existing._id);
      // Preserve a user-assigned module; otherwise pattern-match the new title.
      const moduleId = existing?.moduleId ?? matchModule(event.title);

      const fields = {
        title: event.title,
        description: event.description,
        location: event.location,
        startTime: event.startTime,
        endTime: event.endTime,
        isRecurring: event.isRecurring,
        dayOfWeek: event.dayOfWeek,
        recurrenceStart: event.recurrenceStart,
        recurrenceEnd: event.recurrenceEnd,
        specificDate: event.specificDate,
        icalUid: event.uid,
        moduleId,
      };

      if (existing) {
        await ctx.db.patch(existing._id, fields);
      } else {
        await ctx.db.insert("timetableEvents", {
          userId,
          source: "ical",
          icalFeedId: feedId,
          ...fields,
        });
      }
    }

    // Events that disappeared from the feed are removed, but their tasks are
    // unlinked rather than deleted.
    const vanishedIds = existingEvents
      .filter((event) => !seenIds.has(event._id))
      .map((event) => event._id);
    if (vanishedIds.length > 0) {
      await removeEventsWithDependents(ctx, userId, vanishedIds);
    }

    return feedId;
  },
});
