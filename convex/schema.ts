import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

export default defineSchema({
  ...authTables,

  // ICS feeds imported by the user
  icalFeeds: defineTable({
    userId: v.id("users"),
    url: v.string(),
    name: v.string(),
    lastSynced: v.optional(v.number()),
  }).index("by_user", ["userId"]),

  // User-defined modules for grouping events and tasks
  modules: defineTable({
    userId: v.id("users"),
    name: v.string(),
    patterns: v.array(v.string()),
    color: v.optional(v.string()),
  }).index("by_user", ["userId"]),

  // Individual timetable events (recurring or one-off)
  timetableEvents: defineTable({
    userId: v.id("users"),
    title: v.string(),
    description: v.optional(v.string()),
    location: v.optional(v.string()),
    startTime: v.string(), // "HH:MM"
    endTime: v.optional(v.string()), // "HH:MM"
    // Recurring events
    isRecurring: v.boolean(),
    dayOfWeek: v.optional(v.number()), // 0=Sun,1=Mon,...,6=Sat
    recurrenceStart: v.optional(v.string()), // ISO date YYYY-MM-DD
    recurrenceEnd: v.optional(v.string()), // ISO date YYYY-MM-DD
    // One-off events
    specificDate: v.optional(v.string()), // ISO date YYYY-MM-DD
    // Metadata
    color: v.optional(v.string()),
    source: v.union(v.literal("ical"), v.literal("manual")),
    icalFeedId: v.optional(v.id("icalFeeds")),
    icalUid: v.optional(v.string()), // for deduplication
    moduleId: v.optional(v.id("modules")),
  })
    .index("by_user", ["userId"])
    .index("by_feed", ["icalFeedId"])
    .index("by_feed_uid", ["icalFeedId", "icalUid"]),

  // Per-day occurrence records (created on interaction)
  occurrences: defineTable({
    userId: v.id("users"),
    eventId: v.id("timetableEvents"),
    date: v.string(), // YYYY-MM-DD
    // pending = unresolved, todo = catch-up task exists, done = attended,
    // skipped = intentionally not catching up (never auto-regenerated).
    status: v.union(
      v.literal("pending"),
      v.literal("done"),
      v.literal("todo"),
      v.literal("skipped")
    ),
    completedAt: v.optional(v.number()),
    todoId: v.optional(v.id("todos")),
  })
    .index("by_user_date", ["userId", "date"])
    .index("by_event", ["eventId"])
    .index("by_user_event_date", ["userId", "eventId", "date"]),

  // Titles of events to hide and never generate todos for
  ignoredEventTitles: defineTable({
    userId: v.id("users"),
    title: v.string(),
  }).index("by_user", ["userId"]),

  // Todos (manually created or auto-generated from missed events)
  todos: defineTable({
    userId: v.id("users"),
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.string()), // YYYY-MM-DD
    highPriority: v.boolean(),
    completed: v.boolean(),
    completedAt: v.optional(v.number()),
    sourceOccurrenceId: v.optional(v.id("occurrences")),
    createdAt: v.number(),
    // Category: undefined / "other" treated the same in UI (backwards compat)
    category: v.optional(v.union(
      v.literal("lecture_catchup"),
      v.literal("project"),
      v.literal("other"),
    )),
    // Project sub-tasks
    subTasks: v.optional(v.array(v.object({
      id: v.string(),
      title: v.string(),
      done: v.boolean(),
      completedAt: v.optional(v.number()),
      estimateMinutes: v.optional(v.number()),
      plannedDate: v.optional(v.string()),
      plannedStartTime: v.optional(v.string()),
      focusDate: v.optional(v.string()),
      focusOrder: v.optional(v.number()),
      dismissedDate: v.optional(v.string()),
      notes: v.optional(v.string()),
      links: v.optional(v.array(v.object({
        label: v.optional(v.string()),
        url: v.string(),
      }))),
    }))),
    // Manual progress override (0-100); used when no subTasks or alongside them
    manualProgress: v.optional(v.number()),
    // Effort estimate in minutes; shown alongside a pomo conversion in the UI
    estimateMinutes: v.optional(v.number()),
    // Link any todo to a specific timetable event (not just catchups)
    linkedEventId: v.optional(v.id("timetableEvents")),
    // Manual sort order within each category (set by drag-to-reorder)
    manualOrder: v.optional(v.number()),
    // Module assignment (auto from linked event, or manual override)
    moduleId: v.optional(v.id("modules")),
    // Optional link to an upcoming exam for countdown & rescheduling
    examId: v.optional(v.id("exams")),
    // "My Day" planning: date this task is committed to, plus order within it
    focusDate: v.optional(v.string()),
    focusOrder: v.optional(v.number()),
    // Defer: hidden from urgency (My Day / overdue / next action) until this date
    snoozedUntil: v.optional(v.string()),
  })
    .index("by_user", ["userId"])
    .index("by_user_completed", ["userId", "completed"]),

  // Pomodoro timer sessions
  pomoSessions: defineTable({
    userId: v.id("users"),
    date: v.string(),
    time: v.string(),
    minutes: v.number(),
    topic: v.string(),
    taskId: v.optional(v.id("todos")),
    taskName: v.optional(v.string()),
    subTaskId: v.optional(v.string()),
    subTaskName: v.optional(v.string()),
    notes: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_date", ["userId", "date"]),

  // Upcoming exams for countdowns and workload pacing
  exams: defineTable({
    userId: v.id("users"),
    moduleId: v.optional(v.id("modules")),
    title: v.string(),
    date: v.string(), // YYYY-MM-DD
    time: v.optional(v.string()), // HH:MM
    endTime: v.optional(v.string()), // HH:MM
    location: v.optional(v.string()),
    notes: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_module", ["moduleId"]),

  // Per-user study planning budget, blocked date ranges, and My Day auto-fill
  userPlanning: defineTable({
    userId: v.id("users"),
    defaultDailyBudgetMinutes: v.optional(v.number()),
    dailyBudgets: v.optional(v.array(v.object({
      date: v.string(),
      minutes: v.number(),
    }))),
    blockedRanges: v.optional(v.array(v.object({
      id: v.string(),
      startDate: v.string(),
      endDate: v.string(),
      label: v.string(),
    }))),
    autoFillPlannedToMyDay: v.optional(v.boolean()),
  }).index("by_user", ["userId"]),
});
