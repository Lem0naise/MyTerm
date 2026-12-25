import { internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { datesBetween, dayOfWeekYmd, diffDaysYmd, isYmd } from "./lib/dates";
import {
  computeDailyTotals,
  computeRangeStats,
  getCurrentStreakYmd,
  getRangeStartYmd,
  getSessionsInRangeYmd,
  isBreakSession,
} from "./lib/focusStats";
import {
  aggregateSpent,
  buildStudyPlanDays,
  computeBehindSchedule,
  computeExamCountdowns,
  computeProjectProgress,
  computeSubTaskProgress,
  getEffectiveDailyBudget,
  isDateBlocked,
  planReschedule,
  selectCarryOverEntries,
  selectMyDayEntries,
  selectUnscheduledSubTasks,
  subTaskSpentKey,
} from "./lib/planning";
import { getViewerForUser } from "./users";
import {
  applyRescheduleForUser,
  bulkRemoveTodosForUser,
  bulkUpdateTodosForUser,
  carryOverFocusForUser,
  completeTodoForUser,
  createTodoForUser,
  listTodosForUser,
  patchSubTaskForUser,
  removeTodoForUser,
  reorderFocusForUser,
  reorderTodosForUser,
  setEstimateForUser,
  setFocusForUser,
  snoozeTodoForUser,
  SUBTASK_ITEM_VALIDATOR,
  SUBTASK_LINK_VALIDATOR,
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
  updatePomoForUser,
} from "./pomo";
import {
  createExamForUser,
  listExamsForUser,
  removeExamForUser,
  updateExamForUser,
} from "./exams";
import {
  getPlanningForUser,
  updatePlanningForUser,
} from "./planning";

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
const SUBTASK_ITEM = SUBTASK_ITEM_VALIDATOR;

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
    const [timetable, activeTodos, sessions, exams, planning] = await Promise.all([
      getEventsForDateForUser(ctx, userId, date, dow),
      listTodosForUser(ctx, userId, false),
      listPomoForUser(ctx, userId),
      listExamsForUser(ctx, userId),
      getPlanningForUser(ctx, userId),
    ]);

    const spent = aggregateSpent(sessions);
    const enrich = (t: (typeof activeTodos)[number]) => {
      const progress = computeProjectProgress(t, spent);
      return {
        ...t,
        progressPercent: progress.progressPercent,
        stepPercent: progress.stepPercent,
        effortPercent: progress.effortPercent,
        spentMinutes: progress.spentMinutes,
        remainingMinutes: progress.remainingMinutes,
        allStepsDone: progress.allStepsDone,
      };
    };

    const notSnoozed = activeTodos.filter(
      (t) => !t.snoozedUntil || t.snoozedUntil <= date,
    );

    const myDay = activeTodos
      .filter((t) => t.focusDate === date)
      .sort((a, b) => (a.focusOrder ?? Infinity) - (b.focusOrder ?? Infinity))
      .map(enrich);

    const rawMyDayEntries = selectMyDayEntries(
      activeTodos,
      date,
      planning.autoFillPlannedToMyDay,
    );
    let plannedMinutesToday = 0;
    const myDayEntries = rawMyDayEntries.map((entry) => {
      if (entry.kind === "subtask") {
        const subSpent =
          spent.bySubTask.get(subTaskSpentKey(entry.taskId, entry.subTaskId))?.minutes ?? 0;
        const est = entry.subTask.estimateMinutes ?? null;
        const remainingMinutes = est !== null ? Math.max(0, est - subSpent) : null;
        plannedMinutesToday += remainingMinutes ?? 0;
        return {
          kind: "subtask" as const,
          key: entry.key,
          taskId: entry.taskId,
          taskTitle: entry.todo.title,
          moduleName: entry.todo.moduleName,
          subTaskId: entry.subTaskId,
          title: entry.subTask.title,
          done: entry.subTask.done,
          plannedDate: entry.subTask.plannedDate ?? null,
          focusDate: entry.subTask.focusDate ?? null,
          estimateMinutes: est,
          spentMinutes: subSpent,
          remainingMinutes,
          progressPercent: computeSubTaskProgress(entry.subTask, subSpent),
          autoFilled: entry.autoFilled,
          focusOrder: entry.focusOrder ?? null,
        };
      }
      const progress = computeProjectProgress(entry.todo, spent);
      plannedMinutesToday += progress.remainingMinutes ?? 0;
      return {
        kind: "task" as const,
        key: entry.key,
        taskId: entry.taskId,
        title: entry.todo.title,
        category: entry.todo.category ?? "other",
        moduleName: entry.todo.moduleName,
        dueDate: entry.todo.dueDate ?? null,
        estimateMinutes: progress.estimateMinutes,
        spentMinutes: progress.spentMinutes,
        remainingMinutes: progress.remainingMinutes,
        progressPercent: progress.progressPercent,
        focusOrder: entry.focusOrder ?? null,
      };
    });

    const carryOver = selectCarryOverEntries(activeTodos, date).map((entry) => {
      if (entry.kind === "subtask") {
        return {
          kind: "subtask" as const,
          taskId: entry.taskId,
          taskTitle: entry.todo.title,
          subTaskId: entry.subTaskId,
          title: entry.subTask.title,
          focusDate: entry.subTask.focusDate ?? null,
          plannedDate: entry.subTask.plannedDate ?? null,
          estimateMinutes: entry.subTask.estimateMinutes ?? null,
        };
      }
      return {
        kind: "task" as const,
        taskId: entry.taskId,
        title: entry.todo.title,
        focusDate: entry.todo.focusDate ?? null,
        dueDate: entry.todo.dueDate ?? null,
        estimateMinutes: entry.todo.estimateMinutes ?? null,
      };
    });

    const behindSchedule = computeBehindSchedule(activeTodos, date);
    const examCountdowns = computeExamCountdowns(exams, activeTodos, spent, planning, date);
    const dailyBudgetMinutes = getEffectiveDailyBudget(planning, date);
    const isTodayBlocked = isDateBlocked(date, planning.blockedRanges);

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
      myDayEntries,
      carryOver,
      behindSchedule,
      examCountdowns,
      planning: {
        dailyBudgetMinutes,
        plannedMinutesToday: Math.round(plannedMinutesToday),
        blockedRanges: planning.blockedRanges,
        isTodayBlocked,
        autoFillPlannedToMyDay: planning.autoFillPlannedToMyDay,
      },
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
    const [events, allExams] = await Promise.all([
      getEventsForDateForUser(ctx, userId, date, dayOfWeek),
      listExamsForUser(ctx, userId),
    ]);
    const exams = allExams.filter((exam) => exam.date === date);
    return { date, dayOfWeek, events, exams };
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
    const [allExams, days] = await Promise.all([
      listExamsForUser(ctx, userId),
      Promise.all(
        dates.map(async (date) => {
          const dayOfWeek = dayOfWeekYmd(date);
          const events = await getEventsForDateForUser(ctx, userId, date, dayOfWeek);
          return { date, dayOfWeek, events };
        }),
      ),
    ]);
    return {
      startDate,
      endDate,
      days: days.map((day) => ({
        ...day,
        exams: allExams.filter((exam) => exam.date === day.date),
      })),
    };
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
    const spent = aggregateSpent(sessions);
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
        const taskSpent = spent.byTask.get(t._id);
        const progress = computeProjectProgress(t, spent);
        return {
          ...t,
          progressPercent: progress.progressPercent,
          stepPercent: progress.stepPercent,
          effortPercent: progress.effortPercent,
          remainingMinutes: progress.remainingMinutes,
          allStepsDone: progress.allStepsDone,
          spentMinutes: taskSpent?.minutes ?? 0,
          focusSessionCount: taskSpent?.sessionCount ?? 0,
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

    const [occ, event, mod, exam, sessions] = await Promise.all([
      todo.sourceOccurrenceId ? ctx.db.get(todo.sourceOccurrenceId) : null,
      todo.linkedEventId ? ctx.db.get(todo.linkedEventId) : null,
      todo.moduleId ? ctx.db.get(todo.moduleId) : null,
      todo.examId ? ctx.db.get(todo.examId) : null,
      listPomoForUser(ctx, userId),
    ]);

    const taskSessions = sessions.filter(
      (s) => s.taskId === id && !isBreakSession(s),
    );
    const spent = aggregateSpent(taskSessions);
    const progress = computeProjectProgress(todo, spent);
    const enrichedSubTasks = (todo.subTasks ?? []).map((st) => {
      const subSpent = spent.bySubTask.get(subTaskSpentKey(todo._id, st.id));
      const spentMinutes = subSpent?.minutes ?? 0;
      const est = st.estimateMinutes ?? null;
      return {
        ...st,
        spentMinutes,
        sessionCount: subSpent?.sessionCount ?? 0,
        progressPercent: computeSubTaskProgress(st, spentMinutes),
        remainingMinutes:
          est !== null ? (st.done ? 0 : Math.max(0, est - spentMinutes)) : null,
      };
    });

    return {
      ...todo,
      subTasks: todo.subTasks ? enrichedSubTasks : undefined,
      sourceOccurrenceDate: occ?.date,
      linkedEventTitle: event?.title,
      moduleName: mod?.name,
      examTitle: exam?.title,
      examDate: exam?.date,
      progressPercent: progress.progressPercent,
      stepPercent: progress.stepPercent,
      effortPercent: progress.effortPercent,
      completedSteps: progress.completedSteps,
      totalSteps: progress.totalSteps,
      allStepsDone: progress.allStepsDone,
      effectiveEstimateMinutes: progress.estimateMinutes,
      remainingMinutes: progress.remainingMinutes,
      spentMinutes: progress.spentMinutes,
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
    const spent = aggregateSpent(sessions);
    const idSet = taskIds ? new Set<Id<"todos">>(taskIds) : null;

    const items = todos
      .filter((t) => {
        if (idSet && !idSet.has(t._id)) return false;
        if (category && (t.category ?? "other") !== category) return false;
        return true;
      })
      .map((t) => {
        const taskSpent = spent.byTask.get(t._id);
        const progress = computeProjectProgress(t, spent);
        const subTasks = (t.subTasks ?? []).map((st) => {
          const stSpent = spent.bySubTask.get(subTaskSpentKey(t._id, st.id));
          const spentMinutes = stSpent?.minutes ?? 0;
          const est = st.estimateMinutes ?? null;
          return {
            id: st.id,
            title: st.title,
            done: st.done,
            plannedDate: st.plannedDate ?? null,
            plannedStartTime: st.plannedStartTime ?? null,
            estimateMinutes: est,
            spentMinutes,
            remainingMinutes:
              est !== null ? (st.done ? 0 : Math.max(0, est - spentMinutes)) : null,
            progressPercent: computeSubTaskProgress(st, spentMinutes),
            sessionCount: stSpent?.sessionCount ?? 0,
          };
        });
        return {
          taskId: t._id,
          title: t.title,
          category: t.category ?? "other",
          completed: t.completed,
          moduleName: t.moduleName,
          progressPercent: progress.progressPercent,
          stepPercent: progress.stepPercent,
          effortPercent: progress.effortPercent,
          estimateMinutes: progress.estimateMinutes,
          spentMinutes: progress.spentMinutes,
          remainingMinutes: progress.remainingMinutes,
          sessionCount: taskSpent?.sessionCount ?? 0,
          subTasks,
        };
      });

    return { items };
  },
});

export const listExams = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await listExamsForUser(ctx, userId);
  },
});

export const getPlanningSettings = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await getPlanningForUser(ctx, userId);
  },
});

export const getStudyPlan = internalQuery({
  args: {
    userId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    today: v.string(),
    examId: v.optional(v.id("exams")),
    moduleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, { userId, startDate, endDate, today, examId, moduleId }) => {
    if (!isYmd(startDate) || !isYmd(endDate) || !isYmd(today)) {
      throw new Error("Invalid startDate, endDate, or today (expected YYYY-MM-DD)");
    }
    if (startDate > endDate) {
      throw new Error("startDate must be on or before endDate");
    }
    if (diffDaysYmd(startDate, endDate) >= 62) {
      throw new Error("Date range cannot exceed 62 days");
    }

    const [todos, exams, sessions, planning] = await Promise.all([
      listTodosForUser(ctx, userId, true),
      listExamsForUser(ctx, userId),
      listPomoForUser(ctx, userId),
      getPlanningForUser(ctx, userId),
    ]);

    const spent = aggregateSpent(sessions);
    const days = buildStudyPlanDays({
      startDate,
      endDate,
      todos,
      exams,
      spent,
      planning: {
        ...planning,
        defaultDailyBudgetMinutes: planning.defaultDailyBudgetMinutes ?? undefined,
      },
      today,
      filterExamId: examId,
      filterModuleId: moduleId,
    });
    const unscheduled = selectUnscheduledSubTasks(todos, spent, today, {
      examId,
      moduleId,
      exams,
    });
    const totalPlannedMinutes = days.reduce((sum, d) => sum + d.plannedMinutes, 0);

    return {
      startDate,
      endDate,
      totalPlannedMinutes,
      unscheduledCount: unscheduled.length,
      unscheduled,
      days,
    };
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
    examId: v.optional(v.id("exams")),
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
    examId: v.optional(v.union(v.id("exams"), v.null())),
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
      v.literal("update"),
      v.literal("reorder"),
      v.literal("remove"),
    ),
    subTasks: v.optional(v.array(SUBTASK_ITEM)),
    title: v.optional(v.string()),
    subTaskId: v.optional(v.string()),
    done: v.optional(v.boolean()),
    estimateMinutes: v.optional(v.union(v.number(), v.null())),
    plannedDate: CLEARABLE_STRING,
    plannedStartTime: CLEARABLE_STRING,
    focusDate: CLEARABLE_STRING,
    dismissedDate: CLEARABLE_STRING,
    notes: CLEARABLE_STRING,
    links: v.optional(v.union(v.array(SUBTASK_LINK_VALIDATOR), v.null())),
    orderedSubTaskIds: v.optional(v.array(v.string())),
  },
  handler: async (
    ctx,
    {
      userId,
      id,
      action,
      subTasks,
      title,
      subTaskId,
      done,
      estimateMinutes,
      plannedDate,
      plannedStartTime,
      focusDate,
      dismissedDate,
      notes,
      links,
      orderedSubTaskIds,
    },
  ) => {
    const todo = await ctx.db.get(id);
    if (!todo || todo.userId !== userId) throw new Error("Task not found");
    const current = todo.subTasks ?? [];
    let next = current;

    if (action === "update") {
      if (!subTaskId) throw new Error("subTaskId is required for update");
      await patchSubTaskForUser(ctx, userId, {
        id,
        subTaskId,
        title,
        done,
        estimateMinutes,
        plannedDate,
        plannedStartTime,
        focusDate,
        dismissedDate,
        notes,
        links,
      });
      const updatedTodo = await ctx.db.get(id);
      const updatedSubTasks = updatedTodo?.subTasks ?? [];
      const sessions = await listPomoForUser(ctx, userId);
      const progress = computeProjectProgress(
        { ...(updatedTodo ?? todo), subTasks: updatedSubTasks },
        aggregateSpent(sessions),
      );
      return {
        subTasks: updatedSubTasks,
        progressPercent: progress.progressPercent,
        stepPercent: progress.stepPercent,
        effortPercent: progress.effortPercent,
        allStepsDone: progress.allStepsDone,
        autoCompleted: false,
      };
    }

    if (action === "replace") {
      if (!subTasks) throw new Error("subTasks array is required for replace");
      next = subTasks;
    } else if (action === "add") {
      const trimmed = title?.trim();
      if (!trimmed) throw new Error("title is required for add");
      const newId = subTaskId?.trim() || `st_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      next = [
        ...current,
        {
          id: newId,
          title: trimmed,
          done: done ?? false,
          estimateMinutes: estimateMinutes ?? undefined,
          plannedDate: plannedDate ?? undefined,
          plannedStartTime: plannedStartTime ?? undefined,
          focusDate: focusDate ?? undefined,
          dismissedDate: dismissedDate ?? undefined,
          notes: notes ?? undefined,
          links: links ?? undefined,
        },
      ];
    } else if (action === "toggle") {
      if (!subTaskId) throw new Error("subTaskId is required for toggle");
      const exists = current.some((s) => s.id === subTaskId);
      if (!exists) throw new Error("Sub-task not found");
      next = current.map((s) => {
        if (s.id !== subTaskId) return s;
        const nextDone = done ?? !s.done;
        return {
          ...s,
          done: nextDone,
          completedAt: nextDone ? (s.completedAt ?? Date.now()) : undefined,
        };
      });
    } else if (action === "reorder") {
      if (!orderedSubTaskIds || orderedSubTaskIds.length === 0) {
        throw new Error("orderedSubTaskIds is required for reorder");
      }
      const byId = new Map(current.map((s) => [s.id, s]));
      const ordered: typeof current = [];
      const seen = new Set<string>();
      for (const sid of orderedSubTaskIds) {
        const st = byId.get(sid);
        if (st && !seen.has(sid)) {
          ordered.push(st);
          seen.add(sid);
        }
      }
      for (const st of current) {
        if (!seen.has(st.id)) ordered.push(st);
      }
      next = ordered;
    } else if (action === "remove") {
      if (!subTaskId) throw new Error("subTaskId is required for remove");
      next = current.filter((s) => s.id !== subTaskId);
    }

    await updateSubTasksForUser(ctx, userId, { id, subTasks: next });
    const updatedTodo = await ctx.db.get(id);
    const savedSubTasks = updatedTodo?.subTasks ?? next;
    const sessions = await listPomoForUser(ctx, userId);
    const progress = computeProjectProgress(
      { ...(updatedTodo ?? todo), subTasks: savedSubTasks },
      aggregateSpent(sessions),
    );
    return {
      subTasks: savedSubTasks,
      progressPercent: progress.progressPercent,
      stepPercent: progress.stepPercent,
      effortPercent: progress.effortPercent,
      allStepsDone: progress.allStepsDone,
      autoCompleted: false,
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
    subTaskId: v.optional(v.string()),
    focusDate: v.optional(v.union(v.string(), v.null())),
    dismissDate: v.optional(v.string()),
  },
  handler: async (ctx, { userId, id, subTaskId, focusDate, dismissDate }) => {
    await setFocusForUser(ctx, userId, {
      id,
      subTaskId,
      focusDate: focusDate ?? undefined,
      dismissDate,
    });
    return { id, subTaskId: subTaskId ?? null, focusDate: focusDate ?? null };
  },
});

export const reorderMyDay = internalMutation({
  args: {
    userId: v.id("users"),
    orderedIds: v.optional(v.array(v.id("todos"))),
    orderedEntries: v.optional(
      v.array(
        v.object({
          id: v.id("todos"),
          subTaskId: v.optional(v.string()),
        }),
      ),
    ),
  },
  handler: async (ctx, { userId, orderedIds, orderedEntries }) => {
    const entries: Array<{ id: Id<"todos">; subTaskId?: string }> = orderedEntries
      ? orderedEntries
      : (orderedIds ?? []).map((id) => ({ id }));
    if (entries.length === 0) {
      throw new Error("Provide orderedEntries or orderedIds");
    }
    await reorderFocusForUser(
      ctx,
      userId,
      entries.map((entry, i) => ({
        id: entry.id,
        subTaskId: entry.subTaskId,
        focusOrder: i,
      })),
    );
    return { count: entries.length };
  },
});

export const carryOverMyDay = internalMutation({
  args: {
    userId: v.id("users"),
    action: v.union(v.literal("move_to_today"), v.literal("dismiss")),
    today: v.string(),
    items: v.array(
      v.object({
        id: v.id("todos"),
        subTaskId: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, { userId, ...args }) => {
    return await carryOverFocusForUser(ctx, userId, args);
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
    subTaskId: v.optional(v.string()),
    subTaskName: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, { userId, ...args }) => {
    const id = await addPomoForUser(ctx, userId, args);
    return { id };
  },
});

export const updateFocusSession = internalMutation({
  args: {
    userId: v.id("users"),
    id: v.id("pomoSessions"),
    notes: CLEARABLE_STRING,
    topic: v.optional(v.string()),
    taskId: v.optional(v.union(v.id("todos"), v.null())),
    taskName: CLEARABLE_STRING,
    subTaskId: CLEARABLE_STRING,
    subTaskName: CLEARABLE_STRING,
  },
  handler: async (ctx, { userId, ...args }) => {
    await updatePomoForUser(ctx, userId, args);
    return { updated: true };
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

// ---------------------------------------------------------------------------
// Mutations — Exams & Planning
// ---------------------------------------------------------------------------

export const createExam = internalMutation({
  args: {
    userId: v.id("users"),
    title: v.string(),
    date: v.string(),
    time: v.optional(v.string()),
    endTime: v.optional(v.string()),
    location: v.optional(v.string()),
    notes: v.optional(v.string()),
    moduleId: v.optional(v.id("modules")),
  },
  handler: async (ctx, { userId, ...args }) => {
    const id = await createExamForUser(ctx, userId, args);
    return { id };
  },
});

export const updateExam = internalMutation({
  args: {
    userId: v.id("users"),
    id: v.id("exams"),
    title: v.optional(v.string()),
    date: v.optional(v.string()),
    time: CLEARABLE_STRING,
    endTime: CLEARABLE_STRING,
    location: CLEARABLE_STRING,
    notes: CLEARABLE_STRING,
    moduleId: v.optional(v.union(v.id("modules"), v.null())),
  },
  handler: async (ctx, { userId, ...args }) => {
    await updateExamForUser(ctx, userId, args);
    return { updated: true };
  },
});

export const deleteExam = internalMutation({
  args: { userId: v.id("users"), id: v.id("exams") },
  handler: async (ctx, { userId, id }) => {
    await removeExamForUser(ctx, userId, id);
    return { deleted: true };
  },
});

export const updatePlanningSettings = internalMutation({
  args: {
    userId: v.id("users"),
    defaultDailyBudgetMinutes: v.optional(v.union(v.number(), v.null())),
    dailyBudgets: v.optional(
      v.array(v.object({ date: v.string(), minutes: v.number() })),
    ),
    blockedRanges: v.optional(
      v.array(
        v.object({
          id: v.string(),
          startDate: v.string(),
          endDate: v.string(),
          label: v.string(),
        }),
      ),
    ),
    autoFillPlannedToMyDay: v.optional(v.boolean()),
  },
  handler: async (ctx, { userId, ...args }) => {
    return await updatePlanningForUser(ctx, userId, args);
  },
});

export const rescheduleSubtasks = internalMutation({
  args: {
    userId: v.id("users"),
    today: v.string(),
    startDate: v.optional(v.string()),
    taskId: v.optional(v.id("todos")),
    scope: v.optional(v.union(v.literal("behind_only"), v.literal("all_incomplete"))),
    deadlineDate: v.optional(v.string()),
    dailyBudgetMinutes: v.optional(v.number()),
    dryRun: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    if (!isYmd(args.today)) throw new Error("Invalid today date (expected YYYY-MM-DD)");
    if (args.startDate && !isYmd(args.startDate)) {
      throw new Error("Invalid startDate (expected YYYY-MM-DD)");
    }
    if (args.deadlineDate && !isYmd(args.deadlineDate)) {
      throw new Error("Invalid deadlineDate (expected YYYY-MM-DD)");
    }

    const [todos, sessions, exams, planning] = await Promise.all([
      listTodosForUser(ctx, args.userId, false),
      listPomoForUser(ctx, args.userId),
      listExamsForUser(ctx, args.userId),
      getPlanningForUser(ctx, args.userId),
    ]);

    let deadlineDate = args.deadlineDate;
    if (!deadlineDate && args.taskId) {
      const target = todos.find((t) => t._id === args.taskId);
      if (target?.examId) {
        deadlineDate = exams.find((e) => e._id === target.examId)?.date;
      }
      if (!deadlineDate && target?.dueDate) {
        deadlineDate = target.dueDate;
      }
    }

    const plan = planReschedule({
      todos,
      spent: aggregateSpent(sessions),
      today: args.today,
      startDate: args.startDate,
      taskId: args.taskId,
      scope: args.scope,
      deadlineDate,
      dailyBudgetMinutes: args.dailyBudgetMinutes,
      planning: {
        ...planning,
        defaultDailyBudgetMinutes: planning.defaultDailyBudgetMinutes ?? undefined,
      },
    });

    const dryRun = args.dryRun ?? true;
    let applied = 0;
    if (!dryRun && plan.moves.length > 0) {
      const res = await applyRescheduleForUser(
        ctx,
        args.userId,
        plan.moves.map((m) => ({
          id: m.id as Id<"todos">,
          subTaskId: m.subTaskId,
          plannedDate: m.toDate,
        })),
      );
      applied = res.applied;
    }

    return {
      dryRun,
      applied,
      deadlineDate: deadlineDate ?? null,
      ...plan,
    };
  },
});
