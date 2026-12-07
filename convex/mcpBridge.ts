import { internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { datesBetween, dayOfWeekYmd, isYmd } from "./lib/dates";
import {
  aggregateSpentByTask,
  computeDailyTotals,
  computeRangeStats,
  computeTaskProgress,
  getCurrentStreakYmd,
  getRangeStartYmd,
  getSessionsInRangeYmd,
  isBreakSession,
} from "./lib/focusStats";
import { getViewerForUser } from "./users";
import {
  bulkRemoveTodosForUser,
  bulkUpdateTodosForUser,
  completeTodoForUser,
  createTodoForUser,
  listTodosForUser,
  removeTodoForUser,
  reorderFocusForUser,
  reorderTodosForUser,
  setEstimateForUser,
  setFocusForUser,
  snoozeTodoForUser,
  updateProgressForUser,
  updateSubTasksForUser,
  updateTodoForUser,
} from "./todos";
import {
  createEventForUser,
  getEventsForDateForUser,
  listEventsForUser,
  listFeedsForUser,
  removeEventForUser,
  removeFeedForUser,
} from "./timetable";
import {
  convertOccurrenceToTodoForUser,
  processMissedEventsForUser,
  setOccurrenceStatusForUser,
  unlinkOccurrenceTodoForUser,
} from "./occurrences";
import {
  assignEventModuleForUser,
  autoAssignModulesForUser,
  createModuleForUser,
  listModulesForUser,
  removeModuleForUser,
  updateModuleForUser,
} from "./modules";
import {
  addIgnoredForUser,
  listIgnoredForUser,
  removeIgnoredForUser,
} from "./ignored";
import {
  addPomoForUser,
  clearAllPomoForUser,
  listPomoForUser,
  removePomoForUser,
} from "./pomo";

const CATEGORY_OPT = v.optional(
  v.union(
    v.literal("lecture_catchup"),
    v.literal("project"),
    v.literal("other"),
  ),
);
const CLEARABLE_STRING = v.optional(v.union(v.string(), v.null()));
const CLEARABLE_CATEGORY = v.optional(
  v.union(
    v.literal("lecture_catchup"),
    v.literal("project"),
    v.literal("other"),
    v.null(),
  ),
);
const SUBTASK_ITEM = v.object({
  id: v.string(),
  title: v.string(),
  done: v.boolean(),
});

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getProfile = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await getViewerForUser(ctx, userId);
  },
});

export const getDailyBriefing = internalQuery({
  args: { userId: v.id("users"), date: v.string() },
  handler: async (ctx, { userId, date }) => {
    if (!isYmd(date)) throw new Error("Invalid date (expected YYYY-MM-DD)");
    const dow = dayOfWeekYmd(date);
    const [timetable, activeTodos, sessions] = await Promise.all([
      getEventsForDateForUser(ctx, userId, date, dow),
      listTodosForUser(ctx, userId, false),
      listPomoForUser(ctx, userId),
    ]);

    const spentMap = aggregateSpentByTask(sessions);
    const enrich = (t: (typeof activeTodos)[number]) => {
      const spent = spentMap.get(t._id);
      return {
        ...t,
        progressPercent: computeTaskProgress(t),
        spentMinutes: spent?.minutes ?? 0,
      };
    };

    const notSnoozed = activeTodos.filter(
      (t) => !t.snoozedUntil || t.snoozedUntil <= date,
    );

    const myDay = activeTodos
      .filter((t) => t.focusDate === date)
      .sort((a, b) => (a.focusOrder ?? Infinity) - (b.focusOrder ?? Infinity))
      .map(enrich);

    const overdue = notSnoozed
      .filter((t) => t.dueDate && t.dueDate < date)
      .map(enrich);

    const dueToday = notSnoozed
      .filter((t) => t.dueDate === date)
      .map(enrich);

    const activeProjects = activeTodos
      .filter((t) => t.category === "project")
      .map(enrich);

    const todaySessions = sessions.filter(
      (s) => s.date === date && !isBreakSession(s),
    );
    const todayFocusMinutes = Math.round(
      todaySessions.reduce((sum, s) => sum + s.minutes, 0),
    );

    return {
      date,
      dayOfWeek: dow,
      timetable,
      myDay,
      overdue,
      dueToday,
      activeProjects,
      focus: {
        todayMinutes: todayFocusMinutes,
        todaySessionCount: todaySessions.length,
        currentStreakDays: getCurrentStreakYmd(sessions, date),
      },
      counts: {
        totalActiveTasks: activeTodos.length,
        snoozedTasks: activeTodos.length - notSnoozed.length,
      },
    };
  },
});

export const getTimetableDay = internalQuery({
  args: { userId: v.id("users"), date: v.string() },
  handler: async (ctx, { userId, date }) => {
    if (!isYmd(date)) throw new Error("Invalid date (expected YYYY-MM-DD)");
    const dayOfWeek = dayOfWeekYmd(date);
    const events = await getEventsForDateForUser(ctx, userId, date, dayOfWeek);
    return { date, dayOfWeek, events };
  },
});

export const getTimetableRange = internalQuery({
  args: {
    userId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
  },
  handler: async (ctx, { userId, startDate, endDate }) => {
    if (!isYmd(startDate) || !isYmd(endDate)) {
      throw new Error("Invalid startDate or endDate (expected YYYY-MM-DD)");
    }
    if (startDate > endDate) {
      throw new Error("startDate must be on or before endDate");
    }
    const dates = datesBetween(startDate, endDate);
    if (dates.length > 31) {
      throw new Error("Date range cannot exceed 31 days");
    }
    const days = await Promise.all(
      dates.map(async (date) => {
        const dayOfWeek = dayOfWeekYmd(date);
        const events = await getEventsForDateForUser(ctx, userId, date, dayOfWeek);
        return { date, dayOfWeek, events };
      }),
    );
    return { startDate, endDate, days };
  },
});

export const listTimetableEvents = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await listEventsForUser(ctx, userId);
  },
});

export const listIcalFeeds = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await listFeedsForUser(ctx, userId);
  },
});

export const listIgnoredTitles = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await listIgnoredForUser(ctx, userId);
  },
});

export const listTasks = internalQuery({
  args: {
    userId: v.id("users"),
    includeCompleted: v.optional(v.boolean()),
    category: CATEGORY_OPT,
    moduleId: v.optional(v.id("modules")),
    focusDate: v.optional(v.string()),
    dueBefore: v.optional(v.string()),
    dueAfter: v.optional(v.string()),
    overdueAsOf: v.optional(v.string()),
    highPriority: v.optional(v.boolean()),
    includeSnoozed: v.optional(v.boolean()),
    today: v.optional(v.string()),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const [todos, sessions] = await Promise.all([
      listTodosForUser(ctx, args.userId, args.includeCompleted),
      listPomoForUser(ctx, args.userId),
    ]);
    const spentMap = aggregateSpentByTask(sessions);
    const searchLower = args.search?.trim().toLowerCase();

    let filtered = todos.filter((t) => {
      if (args.category && (t.category ?? "other") !== args.category) return false;
      if (args.moduleId && t.moduleId !== args.moduleId) return false;
      if (args.focusDate && t.focusDate !== args.focusDate) return false;
      if (args.highPriority !== undefined && t.highPriority !== args.highPriority) {
        return false;
      }
      if (args.dueBefore && (!t.dueDate || t.dueDate > args.dueBefore)) return false;
      if (args.dueAfter && (!t.dueDate || t.dueDate < args.dueAfter)) return false;
      if (args.overdueAsOf && (!t.dueDate || t.dueDate >= args.overdueAsOf || t.completed)) {
        return false;
      }
      if (args.includeSnoozed === false && args.today) {
        if (t.snoozedUntil && t.snoozedUntil > args.today) return false;
      }
      if (searchLower) {
        const hay = `${t.title} ${t.description ?? ""} ${t.moduleName ?? ""}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    const totalMatched = filtered.length;
    if (args.limit !== undefined && args.limit > 0) {
      filtered = filtered.slice(0, Math.min(args.limit, 200));
    }

    return {
      totalMatched,
      tasks: filtered.map((t) => {
        const spent = spentMap.get(t._id);
        return {
          ...t,
          progressPercent: computeTaskProgress(t),
          spentMinutes: spent?.minutes ?? 0,
          focusSessionCount: spent?.sessionCount ?? 0,
        };
      }),
    };
  },
});

export const getTask = internalQuery({
  args: { userId: v.id("users"), id: v.id("todos") },
  handler: async (ctx, { userId, id }) => {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId) throw new Error("Task not found");

    const [occ, event, mod, sessions] = await Promise.all([
      todo.sourceOccurrenceId ? ctx.db.get(todo.sourceOccurrenceId) : null,
      todo.linkedEventId ? ctx.db.get(todo.linkedEventId) : null,
      todo.moduleId ? ctx.db.get(todo.moduleId) : null,
      listPomoForUser(ctx, userId),
    ]);

    const taskSessions = sessions.filter(
      (s) => s.taskId === id && !isBreakSession(s),
    );
    const spentMinutes = Math.round(
      taskSessions.reduce((sum, s) => sum + s.minutes, 0),
    );

    return {
      ...todo,
      sourceOccurrenceDate: occ?.date,
      linkedEventTitle: event?.title,
      moduleName: mod?.name,
      progressPercent: computeTaskProgress(todo),
      spentMinutes,
      focusSessions: taskSessions,
    };
  },
});

export const listModules = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await listModulesForUser(ctx, userId);
  },
});

export const listFocusSessions = internalQuery({
  args: {
    userId: v.id("users"),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    topic: v.optional(v.string()),
    taskId: v.optional(v.id("todos")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const sessions = await listPomoForUser(ctx, args.userId);
    const topicLower = args.topic?.trim().toLowerCase();

    let filtered = sessions.filter((s) => {
      if (args.startDate && s.date < args.startDate) return false;
      if (args.endDate && s.date > args.endDate) return false;
      if (topicLower && s.topic.toLowerCase() !== topicLower) return false;
      if (args.taskId && s.taskId !== args.taskId) return false;
      return true;
    });

    const totalMatched = filtered.length;
    const cap = args.limit ? Math.min(Math.max(1, args.limit), 200) : 100;
    filtered = filtered.slice(0, cap);

    return { totalMatched, sessions: filtered };
  },
});

export const getFocusStats = internalQuery({
  args: {
    userId: v.id("users"),
    range: v.union(
      v.literal("today"),
      v.literal("7d"),
      v.literal("30d"),
      v.literal("6m"),
      v.literal("all"),
    ),
    today: v.string(),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
  },
  handler: async (ctx, { userId, range, today, startDate, endDate }) => {
    if (!isYmd(today)) throw new Error("Invalid today (expected YYYY-MM-DD)");
    if (startDate && !isYmd(startDate)) throw new Error("Invalid startDate");
    if (endDate && !isYmd(endDate)) throw new Error("Invalid endDate");

    const sessions = await listPomoForUser(ctx, userId);
    const inRange = getSessionsInRangeYmd(sessions, range, today, startDate, endDate);
    const rangeStart = startDate ?? getRangeStartYmd(range, today, sessions);
    const rangeEnd = endDate ?? today;
    const stats = computeRangeStats(inRange);
    const { days, maxDayMinutes } = computeDailyTotals(inRange);
    const currentStreakDays = getCurrentStreakYmd(sessions, today);

    return {
      range: startDate || endDate ? "custom" : range,
      startDate: rangeStart,
      endDate: rangeEnd,
      currentStreakDays,
      stats,
      maxDayMinutes,
      dailyTotals: days,
    };
  },
});

export const getTaskFocusSummary = internalQuery({
  args: {
    userId: v.id("users"),
    includeCompleted: v.optional(v.boolean()),
    category: CATEGORY_OPT,
    taskIds: v.optional(v.array(v.id("todos"))),
  },
  handler: async (ctx, { userId, includeCompleted, category, taskIds }) => {
    const [todos, sessions] = await Promise.all([
      listTodosForUser(ctx, userId, includeCompleted ?? false),
      listPomoForUser(ctx, userId),
    ]);
    const spentMap = aggregateSpentByTask(sessions);
    const idSet = taskIds ? new Set<Id<"todos">>(taskIds) : null;

    const items = todos
      .filter((t) => {
        if (idSet && !idSet.has(t._id)) return false;
        if (category && (t.category ?? "other") !== category) return false;
        return true;
      })
      .map((t) => {
        const spent = spentMap.get(t._id);
        const spentMinutes = spent?.minutes ?? 0;
        const remainingMinutes =
          t.estimateMinutes !== undefined
            ? Math.max(0, t.estimateMinutes - spentMinutes)
            : null;
        return {
          taskId: t._id,
          title: t.title,
          category: t.category ?? "other",
          completed: t.completed,
          moduleName: t.moduleName,
          progressPercent: computeTaskProgress(t),
          estimateMinutes: t.estimateMinutes ?? null,
          spentMinutes,
          remainingMinutes,
          sessionCount: spent?.sessionCount ?? 0,
        };
      });

    return { items };
  },
});

// ---------------------------------------------------------------------------
// Mutations — Timetable, Occurrences, Ignored
// ---------------------------------------------------------------------------

export const createTimetableEvent = internalMutation({
  args: {
    userId: v.id("users"),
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
    color: v.optional(v.string()),
    moduleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, { userId, ...args }) => {
    const id = await createEventForUser(ctx, userId, { ...args, source: "manual" });
    return { id };
  },
});

export const deleteTimetableEvent = internalMutation({
  args: { userId: v.id("users"), id: v.id("timetableEvents") },
  handler: async (ctx, { userId, id }) => {
    return await removeEventForUser(ctx, userId, id);
  },
});

export const deleteIcalFeed = internalMutation({
  args: { userId: v.id("users"), id: v.id("icalFeeds") },
  handler: async (ctx, { userId, id }) => {
    return await removeFeedForUser(ctx, userId, id);
  },
});

export const setLectureStatus = internalMutation({
  args: {
    userId: v.id("users"),
    eventId: v.id("timetableEvents"),
    date: v.string(),
    status: v.union(v.literal("pending"), v.literal("done"), v.literal("skipped")),
  },
  handler: async (ctx, { userId, ...args }) => {
    return await setOccurrenceStatusForUser(ctx, userId, args);
  },
});

export const createCatchupTask = internalMutation({
  args: {
    userId: v.id("users"),
    eventId: v.id("timetableEvents"),
    date: v.string(),
    dueDate: v.optional(v.string()),
    highPriority: v.optional(v.boolean()),
    today: v.optional(v.string()),
  },
  handler: async (ctx, { userId, ...args }) => {
    const todoId = await convertOccurrenceToTodoForUser(ctx, userId, args);
    return { todoId };
  },
});

export const unlinkCatchupTask = internalMutation({
  args: {
    userId: v.id("users"),
    eventId: v.id("timetableEvents"),
    date: v.string(),
  },
  handler: async (ctx, { userId, ...args }) => {
    return await unlinkOccurrenceTodoForUser(ctx, userId, args);
  },
});

export const processMissedLectures = internalMutation({
  args: {
    userId: v.id("users"),
    today: v.string(),
    lookbackDays: v.optional(v.number()),
  },
  handler: async (ctx, { userId, ...args }) => {
    const created = await processMissedEventsForUser(ctx, userId, args);
    return { created };
  },
});

export const addIgnoredTitle = internalMutation({
  args: { userId: v.id("users"), title: v.string() },
  handler: async (ctx, { userId, title }) => {
    const id = await addIgnoredForUser(ctx, userId, title);
    return { id: id ?? null };
  },
});

export const removeIgnoredTitle = internalMutation({
  args: { userId: v.id("users"), id: v.id("ignoredEventTitles") },
  handler: async (ctx, { userId, id }) => {
    await removeIgnoredForUser(ctx, userId, id);
    return { deleted: true };
  },
});

// ---------------------------------------------------------------------------
// Mutations — Tasks & Projects
// ---------------------------------------------------------------------------

export const createTask = internalMutation({
  args: {
    userId: v.id("users"),
    title: v.string(),
    description: v.optional(v.string()),
    dueDate: v.optional(v.string()),
    highPriority: v.boolean(),
    category: CATEGORY_OPT,
    subTasks: v.optional(v.array(SUBTASK_ITEM)),
    manualProgress: v.optional(v.number()),
    estimateMinutes: v.optional(v.number()),
    linkedEventId: v.optional(v.id("timetableEvents")),
    moduleId: v.optional(v.id("modules")),
    focusDate: v.optional(v.string()),
    snoozedUntil: v.optional(v.string()),
  },
  handler: async (ctx, { userId, ...args }) => {
    const id = await createTodoForUser(ctx, userId, args);
    return { id };
  },
});

export const updateTask = internalMutation({
  args: {
    userId: v.id("users"),
    id: v.id("todos"),
    title: v.optional(v.string()),
    description: CLEARABLE_STRING,
    dueDate: CLEARABLE_STRING,
    highPriority: v.optional(v.boolean()),
    category: CLEARABLE_CATEGORY,
    subTasks: v.optional(v.array(SUBTASK_ITEM)),
    manualProgress: v.optional(v.number()),
    estimateMinutes: v.optional(v.union(v.number(), v.null())),
    linkedEventId: v.optional(v.union(v.id("timetableEvents"), v.null())),
    moduleId: v.optional(v.union(v.id("modules"), v.null())),
    focusDate: CLEARABLE_STRING,
    snoozedUntil: CLEARABLE_STRING,
  },
  handler: async (ctx, { userId, ...args }) => {
    await updateTodoForUser(ctx, userId, args);
    return { updated: true };
  },
});

export const completeTask = internalMutation({
  args: { userId: v.id("users"), id: v.id("todos"), completed: v.boolean() },
  handler: async (ctx, { userId, id, completed }) => {
    await completeTodoForUser(ctx, userId, { id, completed });
    return { id, completed };
  },
});

export const deleteTask = internalMutation({
  args: { userId: v.id("users"), id: v.id("todos") },
  handler: async (ctx, { userId, id }) => {
    await removeTodoForUser(ctx, userId, id);
    return { deleted: true };
  },
});

export const updateSubTasks = internalMutation({
  args: {
    userId: v.id("users"),
    id: v.id("todos"),
    action: v.union(
      v.literal("replace"),
      v.literal("add"),
      v.literal("toggle"),
      v.literal("remove"),
    ),
    subTasks: v.optional(v.array(SUBTASK_ITEM)),
    title: v.optional(v.string()),
    subTaskId: v.optional(v.string()),
    done: v.optional(v.boolean()),
  },
  handler: async (ctx, { userId, id, action, subTasks, title, subTaskId, done }) => {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId) throw new Error("Task not found");
    const current = todo.subTasks ?? [];
    let next = current;

    if (action === "replace") {
      if (!subTasks) throw new Error("subTasks array is required for replace");
      next = subTasks;
    } else if (action === "add") {
      const trimmed = title?.trim();
      if (!trimmed) throw new Error("title is required for add");
      const newId = subTaskId?.trim() || `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      next = [...current, { id: newId, title: trimmed, done: done ?? false }];
    } else if (action === "toggle") {
      if (!subTaskId) throw new Error("subTaskId is required for toggle");
      const exists = current.some((s) => s.id === subTaskId);
      if (!exists) throw new Error("Sub-task not found");
      next = current.map((s) =>
        s.id === subTaskId ? { ...s, done: done ?? !s.done } : s,
      );
    } else if (action === "remove") {
      if (!subTaskId) throw new Error("subTaskId is required for remove");
      next = current.filter((s) => s.id !== subTaskId);
    }

    await updateSubTasksForUser(ctx, userId, { id, subTasks: next });
    return {
      subTasks: next,
      progressPercent: computeTaskProgress({ ...todo, subTasks: next }),
      autoCompleted: next.length > 0 && next.every((s) => s.done),
    };
  },
});

export const setTaskProgress = internalMutation({
  args: { userId: v.id("users"), id: v.id("todos"), manualProgress: v.number() },
  handler: async (ctx, { userId, id, manualProgress }) => {
    await updateProgressForUser(ctx, userId, { id, manualProgress });
    return { id, manualProgress };
  },
});

export const setTaskEstimate = internalMutation({
  args: {
    userId: v.id("users"),
    id: v.id("todos"),
    minutes: v.union(v.number(), v.null()),
  },
  handler: async (ctx, { userId, id, minutes }) => {
    await setEstimateForUser(ctx, userId, { id, minutes });
    return { id, estimateMinutes: minutes };
  },
});

export const setMyDay = internalMutation({
  args: {
    userId: v.id("users"),
    id: v.id("todos"),
    focusDate: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, { userId, id, focusDate }) => {
    await setFocusForUser(ctx, userId, {
      id,
      focusDate: focusDate ?? undefined,
    });
    return { id, focusDate: focusDate ?? null };
  },
});

export const reorderMyDay = internalMutation({
  args: { userId: v.id("users"), orderedIds: v.array(v.id("todos")) },
  handler: async (ctx, { userId, orderedIds }) => {
    await reorderFocusForUser(
      ctx,
      userId,
      orderedIds.map((id, i) => ({ id, focusOrder: i })),
    );
    return { count: orderedIds.length };
  },
});

export const reorderTasks = internalMutation({
  args: { userId: v.id("users"), orderedIds: v.array(v.id("todos")) },
  handler: async (ctx, { userId, orderedIds }) => {
    await reorderTodosForUser(
      ctx,
      userId,
      orderedIds.map((id, i) => ({ id, manualOrder: i })),
    );
    return { count: orderedIds.length };
  },
});

export const snoozeTask = internalMutation({
  args: {
    userId: v.id("users"),
    id: v.id("todos"),
    until: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, { userId, id, until }) => {
    await snoozeTodoForUser(ctx, userId, { id, until: until ?? undefined });
    return { id, snoozedUntil: until ?? null };
  },
});

export const bulkUpdateTasks = internalMutation({
  args: {
    userId: v.id("users"),
    updates: v.array(
      v.object({
        id: v.id("todos"),
        dueDate: CLEARABLE_STRING,
        highPriority: v.optional(v.boolean()),
        category: CLEARABLE_CATEGORY,
        snoozedUntil: CLEARABLE_STRING,
        focusDate: CLEARABLE_STRING,
      }),
    ),
  },
  handler: async (ctx, { userId, updates }) => {
    await bulkUpdateTodosForUser(ctx, userId, updates);
    return { count: updates.length };
  },
});

export const bulkDeleteTasks = internalMutation({
  args: { userId: v.id("users"), ids: v.array(v.id("todos")) },
  handler: async (ctx, { userId, ids }) => {
    await bulkRemoveTodosForUser(ctx, userId, ids);
    return { deleted: ids.length };
  },
});

// ---------------------------------------------------------------------------
// Mutations — Modules
// ---------------------------------------------------------------------------

export const createModule = internalMutation({
  args: {
    userId: v.id("users"),
    name: v.string(),
    patterns: v.array(v.string()),
    color: v.optional(v.string()),
  },
  handler: async (ctx, { userId, ...args }) => {
    const id = await createModuleForUser(ctx, userId, args);
    return { id };
  },
});

export const updateModule = internalMutation({
  args: {
    userId: v.id("users"),
    id: v.id("modules"),
    name: v.optional(v.string()),
    patterns: v.optional(v.array(v.string())),
    color: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, { userId, ...args }) => {
    await updateModuleForUser(ctx, userId, args);
    return { updated: true };
  },
});

export const deleteModule = internalMutation({
  args: { userId: v.id("users"), id: v.id("modules") },
  handler: async (ctx, { userId, id }) => {
    await removeModuleForUser(ctx, userId, id);
    return { deleted: true };
  },
});

export const assignEventModule = internalMutation({
  args: {
    userId: v.id("users"),
    eventId: v.id("timetableEvents"),
    moduleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, { userId, ...args }) => {
    await assignEventModuleForUser(ctx, userId, args);
    return { updated: true };
  },
});

export const autoAssignModules = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await autoAssignModulesForUser(ctx, userId);
  },
});

// ---------------------------------------------------------------------------
// Mutations — Focus / Pomodoro Sessions
// ---------------------------------------------------------------------------

export const logFocusSession = internalMutation({
  args: {
    userId: v.id("users"),
    date: v.string(),
    time: v.string(),
    minutes: v.number(),
    topic: v.string(),
    taskId: v.optional(v.id("todos")),
    taskName: v.optional(v.string()),
  },
  handler: async (ctx, { userId, ...args }) => {
    const id = await addPomoForUser(ctx, userId, args);
    return { id };
  },
});

export const deleteFocusSession = internalMutation({
  args: { userId: v.id("users"), id: v.id("pomoSessions") },
  handler: async (ctx, { userId, id }) => {
    await removePomoForUser(ctx, userId, id);
    return { deleted: true };
  },
});

export const clearAllFocusSessions = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const deleted = await clearAllPomoForUser(ctx, userId);
    return { deleted };
  },
});
