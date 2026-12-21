import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ConvexBridge } from "../convexBridge";
import {
  CATEGORY,
  compact,
  DESTRUCTIVE,
  READ_ONLY,
  registerJsonTool,
  STATS_RANGE,
  TIME_HHMM,
  WRITE_CREATE,
  WRITE_IDEMPOTENT,
  YMD,
} from "../toolHelper";

export function registerFocusTools(server: McpServer, bridge: ConvexBridge) {
  registerJsonTool(
    server,
    "list_focus_sessions",
    {
      description:
        "List logged Pomodoro/focus sessions (newest first), optionally filtered by date range, topic, or linked taskId.",
      inputSchema: z.object({
        startDate: YMD.optional(),
        endDate: YMD.optional(),
        topic: z.string().optional(),
        taskId: z.string().optional(),
        limit: z.number().int().min(1).max(200).optional(),
      }),
      annotations: READ_ONLY,
    },
    (args) => bridge.call("listFocusSessions", compact(args)),
  );

  registerJsonTool(
    server,
    "log_focus_session",
    {
      description:
        "Log a completed Pomodoro/focus session with date (YYYY-MM-DD), start/end wall-clock time (HH:MM), duration in minutes (1–1440), topic, optional linked taskId/taskName, optional subTaskId/subTaskName, and optional session notes.",
      inputSchema: z.object({
        date: YMD,
        time: TIME_HHMM,
        minutes: z.number().int().min(1).max(1440),
        topic: z.string().min(1),
        taskId: z.string().optional(),
        taskName: z.string().optional(),
        subTaskId: z.string().optional(),
        subTaskName: z.string().optional(),
        notes: z.string().optional(),
      }),
      annotations: WRITE_CREATE,
    },
    (args) => bridge.call("logFocusSession", compact(args)),
  );

  registerJsonTool(
    server,
    "update_focus_session",
    {
      description:
        "Update a logged focus session's notes, topic, or task/sub-task link. Pass null to clear optional fields.",
      inputSchema: z.object({
        id: z.string().min(1),
        notes: z.string().nullable().optional(),
        topic: z.string().min(1).optional(),
        taskId: z.string().nullable().optional(),
        taskName: z.string().nullable().optional(),
        subTaskId: z.string().nullable().optional(),
        subTaskName: z.string().nullable().optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("updateFocusSession", compact(args)),
  );

  registerJsonTool(
    server,
    "delete_focus_session",
    {
      description: "Delete a single logged Pomodoro/focus session by ID.",
      inputSchema: z.object({
        id: z.string().min(1),
      }),
      annotations: DESTRUCTIVE,
    },
    ({ id }) => bridge.call("deleteFocusSession", { id }),
  );

  registerJsonTool(
    server,
    "clear_all_focus_sessions",
    {
      description:
        "Permanently delete ALL logged Pomodoro/focus sessions for the user. Requires confirm=true.",
      inputSchema: z.object({
        confirm: z.literal(true).describe("Must be true to confirm deleting all sessions"),
      }),
      annotations: DESTRUCTIVE,
    },
    () => bridge.call("clearAllFocusSessions"),
  );

  registerJsonTool(
    server,
    "get_focus_stats",
    {
      description:
        "Get comprehensive focus/Pomodoro analytics for a rolling range (today, 7d, 30d, 6m, all) or custom startDate..endDate anchored at today: total minutes, session count, active days, averages, best day/weekday, topic breakdown with % shares, longest streak, current streak, and daily totals.",
      inputSchema: z.object({
        range: STATS_RANGE.default("7d"),
        today: YMD.describe("User's local today date (YYYY-MM-DD)"),
        startDate: YMD.optional().describe("Optional custom inclusive start date"),
        endDate: YMD.optional().describe("Optional custom inclusive end date"),
      }),
      annotations: READ_ONLY,
    },
    (args) => bridge.call("getFocusStats", compact(args)),
  );

  registerJsonTool(
    server,
    "get_task_focus_summary",
    {
      description:
        "Get per-task and per-sub-task focus time totals (spentMinutes, sessionCount) alongside effort estimates (estimateMinutes, remainingMinutes) and effort-weighted progressPercent.",
      inputSchema: z.object({
        includeCompleted: z.boolean().optional(),
        category: CATEGORY.optional(),
        taskIds: z.array(z.string().min(1)).optional(),
      }),
      annotations: READ_ONLY,
    },
    (args) => bridge.call("getTaskFocusSummary", compact(args)),
  );
}
