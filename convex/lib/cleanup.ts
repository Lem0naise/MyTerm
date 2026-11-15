// Shared deletion/link cleanup so every path (todo delete, event delete, feed
// delete, ICS re-sync) leaves the timetable and task lists consistent.
//
// Policy: user-authored task content is never deleted by timetable changes.
// Tasks that depended on a deleted occurrence/event are unlinked instead.

import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

export interface DeletedTodoLike {
  _id: Id<"todos">;
  userId: Id<"users">;
  sourceOccurrenceId?: Id<"occurrences">;
}

/**
 * Called before deleting a todo. A catch-up whose lecture was in "todo" state
 * becomes "skipped" (so it is not regenerated), otherwise only the link is
 * cleared. Done/pending lectures keep their own status.
 */
export async function clearOccurrenceForDeletedTodo(
  ctx: MutationCtx,
  todo: DeletedTodoLike,
): Promise<void> {
  const occurrenceId = todo.sourceOccurrenceId;
  if (!occurrenceId) return;
  const occurrence = await ctx.db.get(occurrenceId);
  if (!occurrence || occurrence.userId !== todo.userId) return;
  // Older builds could leave several tasks pointing at one occurrence; only the
  // task the occurrence actually links to may change its state.
  if (occurrence.todoId && occurrence.todoId !== todo._id) return;

  if (occurrence.status === "todo") {
    await ctx.db.patch(occurrenceId, {
      status: "skipped",
      todoId: undefined,
      completedAt: undefined,
    });
  } else {
    await ctx.db.patch(occurrenceId, { todoId: undefined });
  }
}

export interface RemoveEventsResult {
  removedEvents: number;
  removedOccurrences: number;
  unlinkedTodos: number;
}

/**
 * Delete timetable events and their occurrences while preserving tasks:
 * occurrences' todo links are cleared and any task pointing at the deleted
 * event/occurrence loses that reference (title/notes survive).
 */
export async function removeEventsWithDependents(
  ctx: MutationCtx,
  userId: Id<"users">,
  eventIds: Id<"timetableEvents">[],
): Promise<RemoveEventsResult> {
  const verified = new Set<Id<"timetableEvents">>();
  const occurrenceIds = new Set<Id<"occurrences">>();

  for (const eventId of eventIds) {
    const event = await ctx.db.get(eventId);
    if (!event || event.userId !== userId) continue;

    const occurrences = await ctx.db
      .query("occurrences")
      .withIndex("by_event", (q) => q.eq("eventId", eventId))
      .collect();
    for (const occurrence of occurrences) {
      occurrenceIds.add(occurrence._id);
      await ctx.db.delete(occurrence._id);
    }
    await ctx.db.delete(eventId);
    verified.add(eventId);
  }

  // Clear dangling links on every task for this user in one pass.
  let unlinkedTodos = 0;
  const todos = await ctx.db
    .query("todos")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const todo of todos) {
    const eventGone = todo.linkedEventId && verified.has(todo.linkedEventId);
    const occurrenceGone =
      todo.sourceOccurrenceId && occurrenceIds.has(todo.sourceOccurrenceId);
    if (!eventGone && !occurrenceGone) continue;

    const patch: Record<string, unknown> = {};
    if (eventGone) patch.linkedEventId = undefined;
    if (occurrenceGone) patch.sourceOccurrenceId = undefined;
    await ctx.db.patch(todo._id, patch);
    unlinkedTodos++;
  }

  return {
    removedEvents: verified.size,
    removedOccurrences: occurrenceIds.size,
    unlinkedTodos,
  };
}
