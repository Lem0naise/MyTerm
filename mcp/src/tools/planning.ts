import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ConvexBridge } from "../convexBridge";
import {
  compact,
  DESTRUCTIVE,
  READ_ONLY,
  registerJsonTool,
  TIME_HHMM,
  WRITE_CREATE,
  WRITE_IDEMPOTENT,
  YMD,
} from "../toolHelper";

const DAILY_BUDGET_ITEM = z.object({
  date: YMD,
  minutes: z.number().int().min(0).max(1440),
});

const BLOCKED_RANGE_ITEM = z.object({
  id: z.string().min(1),
  startDate: YMD,
  endDate: YMD,
  label: z.string().min(1),
});

export function registerPlanningTools(server: McpServer, bridge: ConvexBridge) {
  registerJsonTool(
    server,
    "list_exams",
    {
      description:
        "List all exams ordered by date, including optional module name/color, time, location, and notes.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => bridge.call("listExams"),
  );

  registerJsonTool(
    server,
    "create_exam",
    {
      description:
        "Create a new upcoming exam with date (YYYY-MM-DD), optional time/endTime (HH:MM), location, notes, and linked moduleId.",
      inputSchema: z.object({
        title: z.string().min(1),
        date: YMD,
        time: TIME_HHMM.optional(),
        endTime: TIME_HHMM.optional(),
        location: z.string().optional(),
        notes: z.string().optional(),
        moduleId: z.string().optional(),
      }),
      annotations: WRITE_CREATE,
    },
    (args) => bridge.call("createExam", compact(args)),
  );

  registerJsonTool(
    server,
    "update_exam",
    {
      description:
        "Update an existing exam. Pass null to clear optional fields (time, endTime, location, notes, moduleId).",
      inputSchema: z.object({
        id: z.string().min(1),
        title: z.string().min(1).optional(),
        date: YMD.optional(),
        time: TIME_HHMM.nullable().optional(),
        endTime: TIME_HHMM.nullable().optional(),
        location: z.string().nullable().optional(),
        notes: z.string().nullable().optional(),
        moduleId: z.string().nullable().optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("updateExam", compact(args)),
  );

  registerJsonTool(
    server,
    "delete_exam",
    {
      description:
        "Delete an exam and clear examId on any linked tasks without deleting the tasks.",
      inputSchema: z.object({
        id: z.string().min(1),
      }),
      annotations: DESTRUCTIVE,
    },
    ({ id }) => bridge.call("deleteExam", { id }),
  );

  registerJsonTool(
    server,
    "get_planning_settings",
    {
      description:
        "Get the user's study planning settings: defaultDailyBudgetMinutes, per-date dailyBudgets overrides, blockedRanges (trips/holidays), and autoFillPlannedToMyDay.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => bridge.call("getPlanningSettings"),
  );

  registerJsonTool(
    server,
    "get_study_plan",
    {
      description:
        "Get the day-by-day study plan across a date range (max 62 days), including planned sub-tasks and standalone tasks per day, daily budget/load/over-budget status, blocked ranges, exams, and unscheduled sub-tasks. Optionally filter by examId or moduleId.",
      inputSchema: z.object({
        startDate: YMD.describe("Inclusive start date (YYYY-MM-DD)"),
        endDate: YMD.describe("Inclusive end date (YYYY-MM-DD)"),
        today: YMD.describe("User's local today date (YYYY-MM-DD)"),
        examId: z.string().min(1).optional(),
        moduleId: z.string().min(1).optional(),
      }),
      annotations: READ_ONLY,
    },
    (args) => bridge.call("getStudyPlan", compact(args)),
  );

  registerJsonTool(
    server,
    "update_planning_settings",
    {
      description:
        "Update study planning settings: defaultDailyBudgetMinutes (pass null to clear), per-date dailyBudgets, blockedRanges, or autoFillPlannedToMyDay.",
      inputSchema: z.object({
        defaultDailyBudgetMinutes: z.number().int().min(0).max(1440).nullable().optional(),
        dailyBudgets: z.array(DAILY_BUDGET_ITEM).optional(),
        blockedRanges: z.array(BLOCKED_RANGE_ITEM).optional(),
        autoFillPlannedToMyDay: z.boolean().optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("updatePlanningSettings", compact(args)),
  );

  registerJsonTool(
    server,
    "reschedule_subtasks",
    {
      description:
        "Deterministically reschedule behind-schedule or all incomplete sub-tasks across available study days, respecting daily budgets, blocked ranges, and optional exam/due deadline. Defaults to dryRun=true to preview moves and capacity warnings; set dryRun=false to apply.",
      inputSchema: z.object({
        today: YMD.describe("User's local today date (YYYY-MM-DD)"),
        startDate: YMD.optional().describe("First day allowed for rescheduled steps (defaults to today)"),
        taskId: z.string().optional().describe("Restrict rescheduling to one project/task"),
        scope: z.enum(["behind_only", "all_incomplete"]).optional(),
        deadlineDate: YMD.optional().describe("Hard end date (steps scheduled strictly before this day)"),
        dailyBudgetMinutes: z.number().int().positive().max(1440).optional(),
        dryRun: z.boolean().default(true).describe("If true (default), previews moves without saving; set false to apply."),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("rescheduleSubtasks", compact(args)),
  );

  registerJsonTool(
    server,
    "carry_over_my_day",
    {
      description:
        "Move unfinished past-focused My Day tasks/sub-tasks to today or dismiss them from My Day.",
      inputSchema: z.object({
        action: z.enum(["move_to_today", "dismiss"]),
        today: YMD,
        items: z
          .array(
            z.object({
              id: z.string().min(1),
              subTaskId: z.string().min(1).optional(),
            }),
          )
          .min(1),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("carryOverMyDay", args),
  );
}
