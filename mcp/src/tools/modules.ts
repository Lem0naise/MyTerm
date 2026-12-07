import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ConvexBridge } from "../convexBridge";
import {
  compact,
  DESTRUCTIVE,
  READ_ONLY,
  registerJsonTool,
  WRITE_CREATE,
  WRITE_IDEMPOTENT,
} from "../toolHelper";

export function registerModuleTools(server: McpServer, bridge: ConvexBridge) {
  registerJsonTool(
    server,
    "list_modules",
    {
      description:
        "List all study modules (courses/subjects) with their title-matching regex patterns and colors.",
      inputSchema: z.object({}),
      annotations: READ_ONLY,
    },
    () => bridge.call("listModules"),
  );

  registerJsonTool(
    server,
    "create_module",
    {
      description:
        "Create a new study module with optional title-matching patterns (e.g. ['COMP101', 'Algorithms']) and color.",
      inputSchema: z.object({
        name: z.string().min(1),
        patterns: z.array(z.string()).default([]),
        color: z.string().optional(),
      }),
      annotations: WRITE_CREATE,
    },
    (args) => bridge.call("createModule", compact(args)),
  );

  registerJsonTool(
    server,
    "update_module",
    {
      description:
        "Update a module's name, matching patterns, or color (pass color=null to clear).",
      inputSchema: z.object({
        id: z.string().min(1),
        name: z.string().min(1).optional(),
        patterns: z.array(z.string()).optional(),
        color: z.string().nullable().optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    (args) => bridge.call("updateModule", compact(args)),
  );

  registerJsonTool(
    server,
    "delete_module",
    {
      description:
        "Delete a module and clear its moduleId reference from any linked timetable events and tasks.",
      inputSchema: z.object({
        id: z.string().min(1),
      }),
      annotations: DESTRUCTIVE,
    },
    ({ id }) => bridge.call("deleteModule", { id }),
  );

  registerJsonTool(
    server,
    "assign_module",
    {
      description:
        "Either assign a specific timetable event to a module (mode='event', pass eventId and optional moduleId) or auto-assign all unmatched events and tasks by pattern (mode='auto_all').",
      inputSchema: z.object({
        mode: z.enum(["event", "auto_all"]),
        eventId: z.string().min(1).optional(),
        moduleId: z.string().min(1).optional(),
      }),
      annotations: WRITE_IDEMPOTENT,
    },
    ({ mode, eventId, moduleId }) => {
      if (mode === "auto_all") return bridge.call("autoAssignModules");
      if (!eventId) throw new Error("eventId is required when mode='event'");
      return bridge.call("assignEventModule", compact({ eventId, moduleId }));
    },
  );
}
