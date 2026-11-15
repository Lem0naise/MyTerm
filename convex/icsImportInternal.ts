// Internal mutation that lives in a plain Convex file (NOT "use node")
// so it can be called from the Node.js action in icsImport.ts.
import { internalMutation } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import type { Id, Doc } from "./_generated/dataModel";
import { removeEventsWithDependents } from "./lib/cleanup";
import {
  hasValidIcsSchedule,
  pairIcsEvents,
  type IncomingIcsEvent,
} from "./lib/ics";
import { matchesPattern } from "./lib/patterns";

/**
 * A moved one-off lecture keeps its occurrence row (and any catch-up task link)
 * by moving that row to the new date. Recurring schedule edits are left alone:
 * there is no unambiguous single row to move.
 */
async function migrateMovedOccurrence(
  ctx: MutationCtx,
  userId: Id<"users">,
  event: Doc<"timetableEvents">,
  next: IncomingIcsEvent,
): Promise<void> {
  if (
    event.isRecurring ||
    next.isRecurring ||
    !event.specificDate ||
    !next.specificDate ||
    event.specificDate === next.specificDate
  ) {
    return;
  }
  const occurrences = await ctx.db
    .query("occurrences")
    .withIndex("by_event", (q) => q.eq("eventId", event._id))
    .collect();
  const own = occurrences.filter((occurrence) => occurrence.userId === userId);
  const atOldDate = own.filter(
    (occurrence) => occurrence.date === event.specificDate,
  );
  const atNewDate = own.some(
    (occurrence) => occurrence.date === next.specificDate,
  );
  if (atOldDate.length !== 1 || atNewDate) return;
  await ctx.db.patch(atOldDate[0]._id, { date: next.specificDate });
}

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
          if (matchesPattern(pattern, title)) return mod._id;
        }
      }
      return undefined;
    }

    // Upsert by UID so re-importing a feed preserves event ids, and therefore
    // occurrence history and linked catch-up tasks. `pairIcsEvents` consumes
    // rows so several events sharing one UID (recurrence overrides) or one
    // fallback UID each pair with a different row instead of overwriting it.
    const existingEvents = (
      await ctx.db
        .query("timetableEvents")
        .withIndex("by_feed", (q) => q.eq("icalFeedId", feedId))
        .collect()
    ).filter((event) => event.userId === userId);

    // Invalid schedules are skipped rather than stored; a row they match is
    // kept (not treated as vanished) so a malformed refresh can't delete it.
    const validEvents: IncomingIcsEvent[] = [];
    const skippedUids = new Set<string>();
    for (const event of events) {
      if (hasValidIcsSchedule(event)) validEvents.push(event);
      else skippedUids.add(event.uid);
    }
    const pairs = pairIcsEvents(existingEvents, validEvents);

    const seenIds = new Set<string>();
    for (const row of existingEvents) {
      if (row.icalUid && skippedUids.has(row.icalUid)) seenIds.add(row._id);
    }

    for (let index = 0; index < validEvents.length; index++) {
      const event = validEvents[index];
      const existing = pairs[index];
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
        await migrateMovedOccurrence(ctx, userId, existing, event);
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
