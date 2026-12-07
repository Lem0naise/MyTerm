import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ConvexBridge } from "../convexBridge";
import {
  CATEGORY,
  compact,
  DESTRUCTIVE,
  READ_ONLY,
  registerJsonTool,
  SUBTASK,
  WRITE_CREATE,
  WRITE_IDEMPOTENT,
  YMD,
} from "../toolHelper";

export function registerTaskTools(server: McpServer, bridge: ConvexBridge) {
  registerJsonTool(
    server,
    "list_tasks",
    {
      description:
        "List tasks, projects, and lecture catch-ups with optional filters (completion, category, module, My Day focusDate, due dates, overdue, priority, snooze, search). Each task includes computed progressPercent and spentMinutes.",
      inputSchema: z.object({
        includeCompleted: z.boolean().optional(),
        category: CATEGORY.optional(),
        moduleId: z.string().optional(),
        focusDate: YMD.optional().describe("Filter to tasks in My Day for this date"),
        dueBefore: YMD.optional(),
        dueAfter: YMD.optional(),
        overdueAsOf: YMD.optional().describe("Return incomplete tasks with dueDate < overdueAsOf"),
        highPriority: z.boolean().optional(),
        includeSnoozed: z.boolean().optional(),
        today: YMD.optional().describe("Required when includeSnoozed=false"),
        search: z.string().optional(),
        limit: z.number().int().min(1).max(200).optional(),
      }),
      annotations: READ_ONLY,
    },
    (args) => bridge.call("listTasks", compact(args)),
  );

  registerJsonTool(
    server,
    "get_task",
    {
      description:
        "Get complete details for a single task or project by ID, including sub-tasks, computed progressPercent, effort estimate, spentMinutes, and linked Pomodoro sessions.",
      inputSchema: z.object({
        id: z.string().min(1),
      }),
      annotations: READ_ONLY,
    },
    ({ id }) => bridge.call("getTask", { id }),
  );

  registerJsonTool(
    server,
    "create_task",
    {
      description:
        "Create a new task or project. Module is auto-matched from title if moduleId is omitted. Use category='project' for multi-step work with subTasks or manualProgress.",
      inputSchema: z.object({
        title: z.string().min(1),
        description: z.string().optional(),
        dueDate: YMD.optional(),
        highPriority: z.boolean().default(false),
        category: CATEGORY.optional(),
        subTasks: z.array(SUBTASK).optional(),
        manualProgress: z.number().min(0).max(100).optional(),
        estimateMinutes: z.number().int().positive().optional(),
        linkedEventId: z.string().optional(),
        moduleId: z.string().optional(),
        focusDate: YMD.optional().describe("Add directly to My Day for this date"),
        snoozedUntil: YMD.optional(),
      }),
      annotations: WRITE_CREATE,
    },
    (args) => bridge.call("createTask", compact(args)),
  );

  registerJsonTool(
    server,
    "update_task",
    {
      description:
        "Update fields on an existing task or project. Pass null to clear optional fields (description, dueDate, category, estimateMinutes, linkedEventId, moduleId, focusDate, snoozedUntil).",
      inputSchema: z.object({
        id: z.string().min(1),
        title: z.string().min(1).optional(),
        description: z.string().nullable().optional(),
        dueDate: YMD.nullable().optional(),
        highPriority: z.boolean().optional(),
        category: CATEGORY.nullable().optional(),
        subTasks: z.array(SUBTASK).optional(),
        manualProgress: z.number().min(0).max(100).optional(),
        estimateMinutes: z.number().int().positive().nullable().optional(),
        linkedEventId: z.string().nullable().optional(),
        moduleId: z.string().nullable().optional(),
        focusDate: YMD.nullable().optional(),
        snoozedUntil: YMD.nullable().optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("updateTask", compact(args)),
  );

  registerJsonTool(
    server,
    "complete_task",
    {
      description:
        "Mark a task completed or incomplete. Automatically syncs any linked lecture occurrence.",
      inputSchema: z.object({
        id: z.string().min(1),
        completed: z.boolean(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("completeTask", args),
  );

  registerJsonTool(
    server,
    "delete_task",
    {
      description:
        "Permanently delete a task. If it is a lecture catch-up task, marks the lecture 'skipped' so it is not auto-recreated.",
      inputSchema: z.object({
        id: z.string().min(1),
      }),
      annotations: DESTRUCTIVE,
    },
    ({ id }) => bridge.call("deleteTask", { id }),
  );

  registerJsonTool(
    server,
    "update_subtasks",
    {
      description:
        "Manage sub-tasks on a task/project: action='add' (title), 'toggle' (subTaskId, optional done), 'remove' (subTaskId), or 'replace' (full subTasks array). Auto-completes the parent task when all sub-tasks are done.",
      inputSchema: z.object({
        id: z.string().min(1),
        action: z.enum(["add", "toggle", "remove", "replace"]),
        title: z.string().min(1).optional(),
        subTaskId: z.string().min(1).optional(),
        done: z.boolean().optional(),
        subTasks: z.array(SUBTASK).optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("updateSubTasks", compact(args)),
  );

  registerJsonTool(
    server,
    "set_task_progress",
    {
      description: "Set manual progress percentage (0–100) on a project task.",
      inputSchema: z.object({
        id: z.string().min(1),
        manualProgress: z.number().min(0).max(100),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("setTaskProgress", args),
  );

  registerJsonTool(
    server,
    "set_task_estimate",
    {
      description:
        "Set a task's effort estimate in minutes, or pass null to clear the estimate.",
      inputSchema: z.object({
        id: z.string().min(1),
        minutes: z.number().int().positive().nullable(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("setTaskEstimate", args),
  );

  registerJsonTool(
    server,
    "set_my_day",
    {
      description:
        "Add a task to 'My Day' for a specific local date (YYYY-MM-DD), or pass focusDate=null to remove it from My Day.",
      inputSchema: z.object({
        id: z.string().min(1),
        focusDate: YMD.nullable(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("setMyDay", args),
  );

  registerJsonTool(
    server,
    "reorder_my_day",
    {
      description:
        "Set the display order of tasks within My Day by providing task IDs in desired order.",
      inputSchema: z.object({
        orderedIds: z.array(z.string().min(1)).min(1),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("reorderMyDay", args),
  );

  registerJsonTool(
    server,
    "reorder_tasks",
    {
      description:
        "Set manual sort order for tasks within a category by providing task IDs in desired order.",
      inputSchema: z.object({
        orderedIds: z.array(z.string().min(1)).min(1),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("reorderTasks", args),
  );

  registerJsonTool(
    server,
    "snooze_task",
    {
      description:
        "Defer a task until a future date (YYYY-MM-DD) so it is hidden from urgency lists, or pass until=null to unsnooze.",
      inputSchema: z.object({
        id: z.string().min(1),
        until: YMD.nullable(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("snoozeTask", args),
  );

  registerJsonTool(
    server,
    "bulk_triage_tasks",
    {
      description:
        "Bulk update (action='update', pass updates array) or bulk delete (action='delete', pass ids array) multiple tasks at once.",
      inputSchema: z.object({
        action: z.enum(["update", "delete"]),
        ids: z.array(z.string().min(1)).optional(),
        updates: z
          .array(
            z.object({
              id: z.string().min(1),
              dueDate: YMD.nullable().optional(),
              highPriority: z.boolean().optional(),
              category: CATEGORY.nullable().optional(),
              snoozedUntil: YMD.nullable().optional(),
              focusDate: YMD.nullable().optional(),
            }),
          )
          .optional(),
      }),
      annotations: DESTRUCTIVE,
    },
    ({ action, ids, updates }) => {
      if (action === "delete") {
        if (!ids || ids.length === 0) {
          throw new Error("ids array is required when action='delete'");
        }
        return bridge.call("bulkDeleteTasks", { ids });
      }
      if (!updates || updates.length === 0) {
        throw new Error("updates array is required when action='update'");
      }
      return bridge.call("bulkUpdateTasks", {
        updates: updates.map((u) => compact(u)),
      });
    },
  );
}
